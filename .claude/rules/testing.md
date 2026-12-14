---
paths:
  - "src/**/*.test.ts"
  - "src/test/**"
  - "vitest*.config.ts"
---

# Testing

Vitest and Supertest only. Before writing a test, copy the closest existing test of the same kind: the `customers`
module has a service, a route and a repository test.

## Pick the level and kind

Take the **lowest level that can really prove the case**.

| Level and kind | Proves | File |
| --- | --- | --- |
| unit `schema` | a Zod schema's rules and transforms | `<module>.validation.test.ts` |
| unit `service` | business rules and the order of checks, with fake repositories | `<module>.service.test.ts` |
| unit `helper` | a pure function or small class (mapper, hasher, token) | `<name>.test.ts` |
| integration `route` | router, middleware, controller and `errorHandler` together, with a fake service | `<actor>.routes.test.ts` |
| integration `repository` | a query, filter, constraint or error translation, on Postgres | `<module>.repository.db.test.ts` |
| integration `service-db` | a transaction that must roll back, or two requests at once | `<module>.service.db.test.ts` |
| E2E `journey` | several endpoints in a row, through the whole app | `<journey>.e2e.test.ts` |

Test one case at two levels only when each proves something different: the repository turns a unique violation into
`EmailAlreadyExistsError`, and the route turns that error into 409.

## When a test file grows

- One test file per source file, with one `describe` per public method.
- Past about 500 lines, split it into a folder inside `__tests__/` named after the source file: one file per method,
  named after the method in kebab-case, and the shared sample rows, fakes and `setup()` in that folder's `setup.ts`.

  ```txt
  modules/auth/__tests__/
    auth.service/
      setup.ts
      register-customer.test.ts
      refresh-customer.test.ts
    customer.routes.test.ts
  ```

- Each split file keeps the outer `describe("<Class>")` and the method's `describe`, so the test names don't change.
- `setup.ts` holds no test and no assertion. It only exports `setup()` and the data builders.
- A split database test keeps the `.db.test.ts` ending on every file (`find-user.db.test.ts`), so `npm test` still
  skips it.
- Split a file in its own change (a `chore/` branch and PR), never inside a feature's PR.

## Every test

- One behavior. Arrange, act and assert, separated by blank lines, with no comments.
- The name says the behavior and the condition: `throws CustomerNotFoundError when no profile is found`,
  `answers 401 without a token and never reads the profile`.
- Go through the public method or the HTTP request, never a private detail. No state shared between tests, and no
  dependence on their order.
- `toStrictEqual` for a whole result or body, so an extra field (a leaked hash) fails the test.
- A failure test asserts the error **and** that the next step never ran or nothing was saved.
- Breaking the line the test protects must make it fail on its own assertion, not on a type error or a crash in
  `setup()`.
- A red test is either a wrong test or a real bug: say which, and why. Never weaken an assertion, and never change app
  code only to turn a test green.

## Unit

- Fake only direct dependencies, through the constructor: a `vi.fn` typed like the real method, cast once
  (`{ findProfileByUserId } as unknown as CustomersRepository`).
- A `setup()` builds the object and returns it with its fakes, so every test starts clean.
- Check calls with `toHaveBeenCalledExactlyOnceWith(...)`, and what must not happen with `not.toHaveBeenCalled()`.
- Rejections: `await expect(service.method(input)).rejects.toThrow(TheError)`. Pass the promise, and await the
  `expect`.
- Transactions: a fake `db` whose `transaction` calls the callback with a fake `tx`. Assert that every write got that
  `tx`.
- A fake repository rejects with the feature error (`new EmailAlreadyExistsError()`), never a driver error, because the
  repository owns that translation.
- Schema tests: `safeParse` one valid body and change one field per test (`it.each` for a group of invalid values).
  Assert **which field** failed. Cover both sides of every boundary (min-1, min, max, max+1) and every transform.
- Never use a database, the network, a file or the real clock (use `vi.setSystemTime`). Never let a fake return the very
  value the test asserts. Test our rule, not Zod or another library.

## Integration

- `route`: mount `build<Actor>Router(new Controller(fakeService))` on a small Express app, behind the real
  `createAuthenticate` (with a fake `authenticate`) and `requireRole`, with the real `errorHandler` last. Assert the
  status, the envelope and `error.code`. Every protected route has: no token is 401, the wrong role is 403, and the
  service is never called.
- `repository`: runs on `db-test` inside `withRollback` (`src/test/with-rollback.ts`), passing `tx` to every call, and
  `afterAll` closes `db`. An expected failure must be the test's last query, because Postgres aborts the transaction
  after an error.
- `service-db`: the service commits its own transaction, so `withRollback` can't be used. Prove a rollback by making a
  late write fail (`vi.spyOn(repository, "method").mockRejectedValueOnce(...)`), then reading that the earlier writes
  are gone. Prove a race with `Promise.allSettled`: exactly one call wins. In `afterEach`, delete only this test's rows,
  by id, in foreign-key order.
- Each test creates its own rows with unique values (`randomUUID()`). Every filter test includes a row that must **not**
  match: a soft-delete test needs a deleted row.
- Never repeat the unit rules through the route, share a row between tests, or `sleep` to wait.

## E2E

No E2E setup exists yet. Ask before adding it: `vitest.e2e.config.ts` with `fileParallelism: false`, a guard that
throws unless the database is `food_test`, and a reset of the tables the journeys write. A journey acts only over HTTP
on the real `src/app.ts`, gets its token by really registering and logging in, and never uses `withRollback`, because
every request commits.

## Database safety

`*.db.test.ts` and E2E tests run only against `db-test` (`npm run test:db` loads `.env.test`, which points to
`food_test` on port 5434). Never run them, or any cleanup, with the dev `DATABASE_URL`. Ask before starting or stopping
the container.
