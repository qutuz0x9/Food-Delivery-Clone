# Test levels

How to choose a level, and the rules that hold at every level. The rules of each level are in `unit.md`,
`integration.md` and `e2e.md`. `feature-build` uses these files for its approval tests, and the `test-designer` agent
uses them to judge tests. The stack is Vitest + Supertest; propose nothing else.

## The three levels

| | Unit | Integration | E2E |
| --- | --- | --- | --- |
| **Question** | Is this one part's logic right? | Do these real parts work together? | Can the user finish the journey? |
| **Real** | only the part under test | 2 or more parts | the whole app and Postgres |
| **Fake** | every dependency | only what is outside the group | only outside services (email, payment) |
| **Speed** | milliseconds | milliseconds to a second | seconds |
| **How many** | most | some | 1–3 per journey |

## The kinds

| Level | Kind | What is tested | Cannot prove | File |
| --- | --- | --- | --- | --- |
| Unit | `schema` | a Zod schema: input rules, transforms | that the route uses the schema | `<module>.validation.test.ts` |
| Unit | `service` | business rules and the order of checks, with fakes | SQL, constraints, rollback | `<module>.service.test.ts` |
| Unit | `helper` | a pure function or small class (mapper, hasher, token) | that anyone calls it | `<name>.test.ts` |
| Integration | `route` | router, middleware, controller and `errorHandler` together, fake service; or one middleware on a small app | business rules, SQL | `<actor>.routes.test.ts`, `<middleware>.test.ts` |
| Integration | `repository` | a repository and Postgres | rules in the service | `<module>.repository.db.test.ts` |
| Integration | `service-db` | a service, its real repositories and Postgres | status codes, the body | `<module>.service.db.test.ts` |
| E2E | `journey` | the whole app over HTTP | every edge case, cheaply | `<journey>.e2e.test.ts` |

## Choosing

Take the **lowest level that can really prove the case**:

- a rule in an `if` of the service, a mapping, an input rule → unit
- a rule in a query, a constraint, a filter, a status, a header, the middleware order → integration
- a transaction that must roll back, two requests at once → integration, kind `service-db`
- several endpoints that must work one after the other → E2E

**The same case at two levels** is right only when each one proves something different (the repository turns a unique
violation into `EmailAlreadyExistsError`; the route turns that error into 409).

## Rules for every test

- **One behavior per test.** Arrange, act, assert, with a blank line between them and no comments.
- **The name says behavior and condition:** `throws CustomerNotFoundError when no profile is found`,
  `answers 401 without a token and never reads the profile`.
- **Through the public method or the HTTP request,** never a private detail.
- **No state between tests,** and no dependence on their order.
- **Exact assertions:** `toStrictEqual` for a whole result, so an extra field (a leaked hash) fails the test.
- **A failure test checks two things:** the error, and that the next step never ran or nothing was saved.
- **It can fail:** breaking the line it protects makes it red, on its own assertion.
- **Same conventions as the app:** ESM imports with `.js`, `import type`, no `any`.

## Two kinds of coverage

- **Case coverage:** every planned case has a test. This is the one that decides if a level is finished.
- **Line coverage:** which lines ran. A line can run with no assertion checking it, so it only finds **forgotten
  cases** (lines that never ran). It needs `@vitest/coverage-v8`, in the same version as Vitest. If it isn't installed,
  don't install it here; use case coverage and the break check.

## Approval tests (written by feature-build)

The few tests that approve a feature, written by Claude during the scaffold:

- for **each piece the user writes**: one success test, and the **one most important failure** (security first, then
  data loss, then a rule of the business)
- for **each endpoint**: one success route test, and one for the most important error status

Everything else (other errors, boundaries, combinations, states, races, journeys) is left for `/feature-test`.
Repository pieces get their two tests on `db-test`, because service tests replace repositories with fakes. If no test
database is configured, the To-Do note gives a manual check instead.
