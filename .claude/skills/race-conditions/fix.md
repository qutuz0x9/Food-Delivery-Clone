# Fix mode: `/race-conditions fix <race> [feature]`

One race, fixed and proved. The proof is a race test that **fails without the fix and passes with it**. A fix without
such a test is a guess.

## 1. Before anything

1. **Find the race** in the feature's race note (`notes.md`). No note: ask the user to describe the race in one line,
   run the hunt steps (`hunt.md`) on that window only, and write a short note.
2. **Branch:** run `git status` and `git branch --show-current`. On `main`, stop, give the command and wait:
   `git switch -c fix/<feature-slug>-race`, or the feature's own branch when it isn't merged yet. Uncommitted changes
   that don't belong to this fix → ask.
3. **`db-test`:** check that it is up (`docker compose -f compose.test.yaml ps`). Down → ask the user to run
   `npm run test:db:up` and `npm run test:db:migrate`.

## 2. Agree the fix

Skip the steps the note already decided.

1. Ask: "How would you stop it?" The user answers, or says `options`.
2. Compare their idea with `catalog.md` ("The fixes", "Never a fix"): what it stops, what it doesn't, the trade-off.
   Give your recommendation, and use theirs when it is valid.
3. **A contract change** (a constraint, a version column, a table): show the change and the migration name, and ask.
   After a yes:
   - before planning, check that existing rows don't break the new rule (a read-only `SELECT` of the duplicates on the
     dev database); if they do, stop and discuss
   - edit `contract.prisma`, `npm run contract:emit`, `npm run migration:plan -- <name>`
   - show the planned migration and ask again, then `npm run db:migrate` and `npm run test:db:migrate`
   - never `prisma migrate dev` or `prisma generate`
4. **Who writes the fix:** "Reply `me` to write it yourself, or `you`."
   - `me`: Claude writes the race test, and the user writes the fix. The hint ladder of `../feature-build/SKILL.md`
     applies, and Claude never types into the user's lines.
   - `you`: Claude writes both.
5. Record the agreed fix and the writer in the note.

## 3. Red: the race test first

A `service-db` test (`../feature-test/integration.md`) in `src/modules/<module>/__tests__/<file>.service.db.test.ts`.
The project already has one to copy: "makes exactly one address the default ..." in
`src/modules/customers/__tests__/delivery-addresses.service.db.test.ts`.

- **Real parts:** the real service, its real repositories and the real `db`, on `db-test` only
  (`assertTestDatabase`).
- **Data:** its own rows with `randomUUID()`, deleted by id in `afterEach`, in foreign key order.
- **Two calls at once:** `Promise.allSettled([...])`. Never `sleep`.
- **Assert the end state and both results:** one call wins and the other fails with the planned error (or both succeed,
  when the rule allows it), and the database holds the one allowed result, read back by your own ids.

### The barrier

`Promise.allSettled` alone may run the two calls one after the other, and the test passes by luck. A **barrier** makes
the overlap certain: each call waits at one point until both calls have arrived.

```ts
const createBarrier = (count: number): (() => Promise<void>) => {
  let arrived = 0;
  let release = (): void => undefined;
  const allArrived = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    arrived += 1;
    if (arrived === count) release();
    return allArrived;
  };
};
```

The returned function is not `async` on purpose: a call counts as arrived the moment it is made. Put the helper in the
test file; move it to `src/test/` when a second test needs it.

**Where to wait.** Spy on the repository method that **starts** the window (the read). Count the arrival when the call
starts, and wait after the real method returns, so both reads happen before either write:

```ts
const arrive = createBarrier(2);
const findOwned = repository.findOwned.bind(repository);
vi.spyOn(repository, "findOwned").mockImplementation(async (...args) => {
  const bothArrived = arrive();
  const row = await findOwned(...args);
  await bothArrived;
  return row;
});
```

**The trap: a barrier behind a lock hangs.** After the fix, the second call may wait on a lock. If that lock is taken
before the spied method, the second call never arrives, the first waits forever, and the test times out. Two ways out:

- Count arrival on entering the **lock** method, before it can block, and hold only the first caller after its write.
  `holdFirstWriterUntilBothArrive` in the delivery addresses test does this.
- Services take their `TransactionRunner` in the constructor, so the test can pass one that waits at the barrier right
  after the transaction begins, before any query. Both transactions start together; then the lock, if any, decides the
  order. This needs no knowledge of the window, but the overlap is likely rather than certain: run it several times.

A test that hangs means the barrier is behind a lock.

### Run it red

`npm run test:db -- <file> -t "<name>"`. It must **fail on its assertion** (the bad end state), not on a setup error or a
timeout. If it passes before the fix, the barrier isn't inside the window: move it. If the race still doesn't happen,
say so and stop: the race goes back to `Possible` in the note.

## 4. Green: the fix

- Write it as agreed (`catalog.md` shows the project's shape for each fix), or, with `me`, wait for the user's `done`.
- Translate the database's answer: `23505` → the feature's 409 error in the repository; a count of 0 → the planned 404
  or 409.
- A new error or status: update `docs/api/` in the same change and run `npm run lint:api` (`CLAUDE.md`, "OpenAPI
  Spec").
- Run the race test again: it passes. Run it 3 times: a race test that passes only sometimes proves nothing.

## 5. Check the proof

- **Break check:** in a temporary copy (`../feature-build/stack.md`, "Temporary copy"), remove the guard (the constraint
  check, the condition in the `where`, the lock) and run the race test in the copy. It must fail on its assertion.
  Delete the copy, even when a step fails.
- **Review the fix** against "Never a fix" in `catalog.md` and the lock rules: lock before read, a short transaction,
  nothing external inside, one lock order.
- **The other writers:** every endpoint that writes the same state needs the same guard. Add the ones without it to the
  note as new races.

## 6. Verify and record

1. Run `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`, `npm run test:db -- <file>`, and
   `npm run lint:api` when the spec changed. Keep the real output. A red result is fixed, or reported as it is.
2. **The note:** the race's status becomes `fixed`, with the fix, the test, the red and green results and the break
   check (`notes.md`). Update its row in `## Decisions`.
3. **In chat, short:** what changed, the red → green proof, the break check, anything still open, and a draft commit
   message: `fix(<scope>): <summary>`, with the scope from `git log` and a body of 2–3 lines on why. The user commits.
