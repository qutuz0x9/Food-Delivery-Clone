---
paths:
  - "src/modules/**/*.ts"
  - "src/middlewares/**/*.ts"
  - "src/common/**/*.ts"
---

# Module Layers

How each layer of a module is written. The folder layout is in `CLAUDE.md` ("Planned Architecture"), and the rules
that cross layers (errors, logging, DTOs, transactions, soft deletes) are in `coding-conventions.md`. Copy the closest
existing module (`customers`, `auth`) before inventing a new shape.

## Wiring

- Every layer is a class that gets its dependencies through the constructor and keeps each one in a `private readonly`
  field (no constructor parameter properties, because `erasableSyntaxOnly` is on).
- `<module>.module.ts` is the only file that calls `new` with the real `db`. It exports the router, and the service when
  another module needs it (through `index.ts`).
- A route file exports `build<Actor>Router(controller)` and only wires paths, `validate(...)` and controller methods, so
  a test can mount it with a fake service.
- Every module router is mounted in `src/routes.ts`. The guards for an actor's own data (`authenticate`,
  `requireRole(...)` on `/customers`) are applied there, where the router is mounted.

## Validation

- `<module>.validation.ts` holds each Zod schema with its `z.infer` type right under it.
- Zod is v4: use `z.email()`, `z.uuid()` and `z.enum(CONST_OBJECT)`, not the v3 forms such as `z.string().email()`.
- Every string is trimmed first, then gets the length limits of its contract column (`@db.VarChar(n)`). Every rule has
  its own message.
- A rule that needs the database (unique, exists, belongs to the caller) is checked in the service, not in Zod.

## Mappers

- `<module>.mapper.ts` exports pure `to<Thing>Response(row, ...)` functions that list every response field by name, so a
  new column never leaks into a response. Timestamps go out as ISO strings (`parseUtcTimestamp(...).toISOString()`).
- Response types live in `<module>.types.ts`.

## Controllers

- Methods are arrow-function properties (`getMe = async (req, res) => { ... }`), so `this` stays bound when the router
  calls them.
- A method reads the validated input, calls one service method, and sends
  `res.status(n).json({ success, message, data })`. No business rule and no database call.
- Validated input is `req.body` (replaced by the parsed body) and `res.locals.validated.params` / `.query`. Never read
  raw `req.params` or `req.query`: Express 5 makes `req.query` read-only, so `validate` can't replace it.

## Errors

- Feature errors live in `<module>.errors.ts`, extend a class from `src/common/errors/http-errors.ts`, and fix their
  message and `code` (`CustomerNotFoundError` is 404 `CUSTOMER_NOT_FOUND`).
- `errorHandler` knows only `AppError`, `ZodError` and "anything else is a 500". Never map database error codes there.
- Database errors are translated in the repository: a unique violation (`sqlState` `23505` plus the constraint name)
  becomes the feature error, as in `auth.repository.ts`. Services, and their tests, never see a driver error.

## Repositories and transactions

- Every repository method takes `client: DbClient = this.db` as its **last** parameter, so a service can run it inside a
  transaction.
- A service that opens a transaction depends on `TransactionRunner`, not `Db`. Inside
  `this.db.transaction(async (tx) => ...)`, pass `tx` to every repository call: a call without it writes outside the
  transaction and is not rolled back. A lint warning about an unused `tx` usually means exactly this.
- Nothing slow or external runs inside a transaction (email, HTTP, a payment provider). It runs after the commit.
- Queries: look up by a unique column when one exists, `select` only the columns the caller needs (never `passwordHash`
  for a profile), never load many rows to check one, and never query inside a loop (N+1).
- Every promise is awaited or returned. A `catch` translates the error into a feature error or rethrows it; it never
  swallows it.

## Comments

- Almost none. Make the code explain itself: precise names, small functions, named constants.
- One short line only when the code can't say it and a reader might "fix" it into a bug: a race, a database or library
  quirk, a security reason (`// customers.id has no database default.`).
- Never: comments that repeat the code, file or class header essays, section banners, plan or issue references, or any
  comment in a test (the test name explains the test).
