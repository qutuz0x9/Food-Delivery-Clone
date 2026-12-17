# Food Delivery Clone

[![CI](https://github.com/qutuz0x9/Food-Delivery-Clone/actions/workflows/ci.yml/badge.svg)](https://github.com/qutuz0x9/Food-Delivery-Clone/actions/workflows/ci.yml)

A backend for a food delivery platform in the style of Uber Eats or Talabat, built with **TypeScript**, **Express 5**
and **Prisma 8** on **PostgreSQL**. It serves four actors:

- **Customers** browse restaurants and menus, save delivery addresses, order through a cart, track orders and leave
  reviews.
- **Restaurants** run their branches, menus, opening hours, promotions and incoming orders.
- **Drivers** manage vehicles and documents, accept delivery requests, share their location and track earnings and
  payouts.
- **Administrators** oversee accounts, orders, refunds and payouts, with every change recorded in an audit log.

The REST API is versioned under `/api/v1` and documented with OpenAPI 3.0.3.

## Status

The data model and the API documentation cover the whole platform. The business logic is being built one feature at a
time, each one designed, reviewed and tested before it is merged.

### Built and tested

| Area | Endpoints |
| --- | --- |
| Customer accounts | `POST /auth/register/customer`, `POST /auth/login/customer`, `POST /auth/refresh/customer`, `POST /auth/logout/customer` |
| Customer profile | `GET /customers/me`, `PATCH /customers/me`, `POST /customers/me/change-password` |
| Delivery addresses | `GET` and `POST /customers/me/addresses`, `GET`, `PATCH` and `DELETE /customers/me/addresses/{addressId}` |
| Driver accounts | `POST /auth/register/driver`, `POST /auth/login/driver` |
| Public lists | `GET /cities`, `GET /cuisines`, `GET /payment-methods` |

What these already do:

- **Authentication:** short-lived JWT access tokens, and refresh tokens in an `HttpOnly` cookie. Refresh tokens rotate
  on every use, and a reused token revokes its whole chain (theft detection).
- **Authorization:** an `authenticate` middleware checks the token and the account's state on every request, and
  `requireRole` guards each actor's routes. A customer only ever reaches their own data: the id comes from the token,
  never from the URL or the body.
- **Account safety:** passwords are hashed with scrypt and a random salt. Changing the password, email or phone number
  ends every session on every device. Login, profile and password routes are rate limited.
- **Consistency:** every multi-table write runs in one database transaction. Database rules (unique emails, one default
  address) are backed by constraints, and races are closed with row locks where a count or a default depends on them.

### Documented, not built yet

Restaurants, menus, carts and orders, payments and refunds, dispatch and deliveries, reviews, and the administrator
area. Every route is listed in [APIs-Endpoints.md](docs/requirements/APIs-Endpoints.md) and described in the
[OpenAPI spec](docs/api/openapi.yaml).

## Tech stack

| Part | Choice |
| --- | --- |
| Runtime | Node.js 24, TypeScript 7 (strict, ESM) |
| Web | Express 5, cookie-parser, cors, express-rate-limit |
| Database | PostgreSQL 18, Prisma 8 (data contract, planned migrations) |
| Validation | Zod 4 |
| Auth | jsonwebtoken, scrypt from `node:crypto` |
| Logging | pino and pino-http, with secrets redacted |
| API docs | OpenAPI 3.0.3, Swagger UI, Redocly lint |
| Tests | Vitest and Supertest |
| Tooling | oxlint (type-aware), markdownlint, Docker Compose, GitHub Actions |

## Architecture

The code is organized by **business domain**, not by actor or layer. One module owns the rules of its tables, and each
actor gets a thin route file inside it, so an order's rules live in one place even though customers, restaurants,
drivers and admins all touch it.

```txt
src/
  index.ts            starts the server
  app.ts              middleware, Swagger UI, routes, error handler
  routes.ts           mounts every module under /api/v1, with its guards
  config/             environment validation, logger
  common/             error classes, password hasher, helpers
  middlewares/        authenticate, requireRole, validate, rate limit, request logger, error handler
  prisma/             contract.prisma (the data model), generated contract files, db client
  modules/
    auth/             accounts, tokens, sessions for every actor
    customers/        profile, delivery addresses
    cities/  payments/  restaurants/  ...
  scripts/            seed, OpenAPI to Postman
```

Inside a module, a request goes through the same layers:

```txt
route → validate (Zod) → controller → service → repository → PostgreSQL
                                          ↓ throws AppError
                                     errorHandler → { success: false, message, error: { code, fields? } }
```

- **Controllers** read validated input and shape the response. **Services** hold every business rule and open
  transactions. **Repositories** are the only layer that queries the database, and they translate database errors
  (such as a unique violation) into feature errors.
- A module writes only its own tables. It reaches another module through that module's `index.ts`, never its
  repository.
- Every layer is a class with its dependencies passed to the constructor, so tests swap them for fakes.

### Sources of truth

- [`src/prisma/contract.prisma`](src/prisma/contract.prisma) is the only definition of the database: tables,
  constraints, enums and relations. Every endpoint and rule is derived from it.
- [`docs/api/`](docs/api/openapi.yaml) is the API surface, split into `paths/`, `schemas/` and `responses/` per
  domain. When the spec and the contract disagree, the contract wins.
- [`.claude/rules/domain-rules.md`](.claude/rules/domain-rules.md) lists the business rules (accounts, cities and
  branches, cart and orders, dispatch, payments, reviews).
- `docs/dbdesign/` and `docs/requirements/Functional-Requirements.md` are early drafts, kept only for history.

## Getting started

You need Node.js 24 and Docker.

### With Docker (recommended)

```sh
npm install
cp .env.dev.example .env.dev        # then set JWT_ACCESS_SECRET (at least 32 characters)
npm run docker:dev:up               # PostgreSQL, the API with hot reload, migrations and pgAdmin
npm run docker:dev:seed             # demo data, on an empty database only
```

- API: <http://localhost:3000/api/v1>
- Swagger UI: <http://localhost:3000/api-docs>
- pgAdmin: <http://localhost:5050>, or `npm run docker:dev:psql` / `docker:dev:pgcli` for a terminal

The seed creates cities, administrators, customers, restaurants with branches and menus, drivers, orders and carts.
Every seeded user signs in with the password `Password123!`, for example `ahmed.hassan@example.com`.

`npm run docker:dev:logs` follows the logs, and `npm run docker:dev:reset` removes the containers and the data.

### Without Docker

```sh
npm install
cp .env.example .env                # DATABASE_URL to your PostgreSQL, JWT_ACCESS_SECRET
npm run db:migrate                  # apply the planned migrations
npm run db:seed
npm run dev                         # http://localhost:3000, restarts on changes in src/ and docs/api/
```

### Changing the database

Edit `src/prisma/contract.prisma`, then:

```sh
npm run contract:emit               # regenerate contract.json and contract.d.ts
npm run migration:plan -- <name>    # plan a migration, review it
npm run db:migrate                  # apply it
```

## Tests

| Command | What it runs |
| --- | --- |
| `npm test` | unit and route tests: schemas, services with fake repositories, routes with Supertest |
| `npm run typecheck` | the type check of `src/`, tests included |
| `npm run test:db:up` | starts a separate, empty PostgreSQL for tests (port 5434) |
| `npm run test:db:migrate` | applies the migrations to it |
| `npm run test:db` | repository and service tests on that database, each in a transaction that is rolled back |
| `npm run test:db:down` | stops it, and its data is gone |

The database tests never touch the development database: they read `.env.test` (copy it from `.env.test.example`).

## Quality checks

```sh
npm run lint          # oxlint with type-aware rules
npm run lint:api      # Redocly lint of the OpenAPI spec
npm run build         # compile to dist/
npm run typecheck
npm test
```

[CI](.github/workflows/ci.yml) runs all of them on every pull request and push to `main`, runs the database tests on a
fresh PostgreSQL, and fails if the generated contract files are not committed.

## API documentation

- Browse it at `/api-docs` while the app runs. The spec is bundled at startup.
- `npm run bundle:api` writes one file, `dist/openapi.bundled.yaml`, for Apidog or Postman.
- `npm run postman:cases` builds a Postman collection with a success case and failure cases for every operation.

## Contributing

Work starts from a GitHub issue, on a `feature/`, `fix/`, `chore/` or `docs/` branch, with
[Conventional Commits](https://www.conventionalcommits.org) and one topic per pull request. See
[CONTRIBUTING.md](.github/CONTRIBUTING.md), and [SECURITY.md](.github/SECURITY.md) to report a vulnerability.

## License

Released under the [MIT License](LICENSE).
