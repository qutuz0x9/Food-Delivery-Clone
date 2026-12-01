# Integration level

Two or more real parts: do they work together? Only what is outside the group is fake. Limit: **3 tests** by the user.

## Integration questions

Part 1:

1. **The group.** Which parts work together in each case? Where is the edge of the group, and what stays fake outside
   it?
2. **Why not unit.** For each case: what would a fake hide here?
3. **Data.** Which rows must exist before the test? Which rows must exist and must **not** match? Who cleans them, and
   how?

Part 2:

1. **Assert.** For each test: what must the result be, what must the database hold afterwards, and what must it **not**
   hold?
2. **Break and don't repeat.** For each test: which line (a filter, a constraint, a middleware), if you remove it, must
   make it fail? Which unit rules do you not repeat here, and which cases get no test?

## Integration rules

Must:

- prove what a fake can't: filters, joins, constraints, error translation, rollback, middleware order, the envelope
- keep the part that does the proving **real** (Postgres for a repository, the real middleware for a route)
- build its own data with unique values (`randomUUID()`), so no test needs another one
- include a row that must **not** match, for every filter: a soft-delete test with no deleted row proves nothing
- leave the database as it found it

Never:

- the dev database
- a repeat of the unit rules (every invalid email again through the route)
- a shared row that several tests change
- `sleep` to wait for something

## Kinds of integration test

### route

- Mount `build<Actor>Router(new Controller(fakeService))` on a small Express app, with the real `authenticate` and
  `requireRole` (their own service is fake), and the real `errorHandler` last. No database.
- Assert the status, and the body with the envelope. Errors: the status and `error.code`.
- Always include: no token → 401, wrong role → 403, and the service was never called.
- A middleware alone: mount it on a small app with one test route, and check both that it stops and that it lets pass.

### repository

- Runs on `db-test`, inside `withRollback` (`src/test/with-rollback.ts`), passing `tx` to every call. `afterAll` closes
  `db`.
- Postgres aborts a transaction after an error, so an expected failure is the test's **last** query.

### service-db

Only for a feature with a transaction or a race.

- The real service, its real repositories and the real `db`. The service opens **its own transaction and commits**, so
  `withRollback` can't be used, and can't prove rollback anyway.
- **Rollback:** make a late write fail (`vi.spyOn(realRepository, "method").mockRejectedValueOnce(...)`), then read the
  database: nothing of the earlier writes is there.
- **Race:** two calls at once with `Promise.allSettled`; exactly one wins, and the database holds one result.
- **Cleanup:** in `afterEach`, delete only the rows this test created, by their ids, in foreign key order.
- Committed rows are visible to other test files that run at the same time. Assert by your own ids. If another test
  reads the whole table, run with `--no-file-parallelism`.

**One-time setup for service-db** (ask before adding it): `src/test/assert-test-database.ts`, called before the first
query. It throws unless the database in `DATABASE_URL` is named `food_test`.

## Integration commands

- Route: `npx vitest run <file> -t "<name>"` · all: `npm test`
- Database: `npm run test:db:up`, `npm run test:db:migrate`, then `npm run test:db -- <file>`
