# E2E level

The whole app, as a user meets it: can they finish the journey? API level only: real HTTP requests with Supertest, no
browser. Limit: **1 test** by the user.

## E2E questions

Part 1:

1. **The journey.** Who is the user, and what do they want to finish? Why does the business care if it breaks?
2. **The requests.** List the HTTP requests in order. What does each one take from the one before (a token, a cookie,
   an id)?
3. **The start.** What must exist before the first request? What is cleaned, and when? Which outside services are fake?

Part 2:

1. **Proof.** What shows that the journey succeeded? Which failure of this journey matters most (a logged-out token
   that still works)?
2. **Not here.** What is already proved by a lower level, so this test doesn't check it? Which part of the app, if you
   break it, must make this test fail?

## E2E rules

Must:

- act **only through HTTP**, on the real app (`src/app.ts`), with the real middleware and the real database
- get its token by really registering and logging in, never by signing one in the test
- read as a story: one journey, several requests, a short check after each one and a full check at the end
- start from empty tables, and create what it needs through the API; seed only what no endpoint can create
- read the database directly only for something no endpoint shows

Never:

- call a service or a repository to act
- one test per endpoint, or one per validation rule
- depend on another E2E test
- use `withRollback`: the app uses the global `db`, so every request commits

## E2E setup

It doesn't exist yet. Ask before adding it, and add it only when the map needs an E2E test:

- `vitest.e2e.config.ts`: includes `src/**/*.e2e.test.ts`, `fileParallelism: false` (the tests share one database).
- `vitest.config.ts`: exclude `**/*.e2e.test.ts`, so `npm test` stays fast. Add the new config to
  `tsconfig.tooling.json`.
- `npm run test:e2e`: the same as `test:db`, with the new config and `DOTENV_CONFIG_PATH=.env.test`.
- `src/test/assert-test-database.ts` (shared with `service-db`, see `integration.md`): **throws unless the database in
  `DATABASE_URL` is named `food_test`**.
- `src/test/reset-database.ts`: calls the check above, then empties the tables the journeys write.
- `.env.test` also needs the app's own variables, because the whole app starts. Update `.env.test.example`.

## E2E commands

- `npm run test:db:up`, `npm run test:db:migrate`, then `npm run test:e2e -- <file>`
