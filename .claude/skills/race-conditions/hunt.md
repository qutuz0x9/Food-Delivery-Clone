# Hunt and design modes

The method follows PortSwigger's predict → probe → prove, turned around for the owner of the code: map the shared
state, find the windows, then prove or rate each one.

## Hunt mode: `/race-conditions <feature>`

### Read (silently)

1. **The feature:** its plan (`01- (Plan) <Feature>.md` in the vault folder for a ship feature, else `.learning/plans/<slug>.md`), its vault folder (`notes.md`, "Where"), above all the Logic
   & Flow note's `## Two requests at once` section, and its race note if one exists (continue it, don't start over).
2. **The code, in the order a request runs:** routes → controller → service → repository. Note every read, every check
   and every write, and whether it runs inside `db.transaction` with `tx`.
3. **The tests:** the feature's `*.db.test.ts` files. A race test that exists already proves or guards something.
4. **The contract:** every model the feature writes, with its `@unique`, `@@unique`, partial and expression indexes,
   CHECK constraints, status enums, foreign keys, and cached columns (counters, averages, timestamps copied from a
   history).
5. **The rules:** the `domain-rules.md` sections of the domain, and "Where races hide in this project" in `catalog.md`.
6. **The other writers:** search `src/` for each model the feature writes (`rg "orm\.\w+\.<Model>\b" src`), and
   `docs/requirements/APIs-Endpoints.md` for routes that will write the same tables. Another endpoint on the same row is
   a multi-endpoint race, even before it is built: note it as `Possible`.

### 1. Map the shared state

For every write of the feature, one row:

| Table.column | Keyed on | Other writers (endpoint, actor) | Rule | Guard today |
| --- | --- | --- | --- | --- |

`Guard today` is one of: a constraint (by name), a conditional write, a lock, a check in JS after a read, or nothing.

Ask three questions per row:

- **Where does the state live?** A PostgreSQL row can be guarded. Node memory, a JWT or an outside service can't be
  guarded by the database: suspect it.
- **Editing or appending?** Editing a shared row → lost update, check-then-update. Appending rows → duplicates, limits.
- **Keyed on what?** Two requests collide only on the same key. Who can send two at once on that key: the same user, two
  actors, the system?

### 2. Find the windows

Every guard that is "a check in JS after a read" has a window: each `await` between the read and the write. Write down
the read (`file:line`), the check and the write, then ask:

- Does the write repeat the condition in its `WHERE`, and is its count checked?
- Is the read inside the same transaction, after a lock?
- Does a constraint stop the bad result anyway? Then the race is ⚪ Guarded: check that the error becomes the right
  status (409, not 500).

Also look for these shapes:

- `.first()`, then `.create(...)` → check-then-insert
- a value read, changed in JS and written back → lost update
- a whole row spread into an update (`{ ...row, field }`) → lost update of the other columns
- a `count` or `sum`, then a write → limit on a total
- a status read, then a status update with only the id in the `where` → check-then-update
- several writes for one action outside one `db.transaction` → half-done state
- an HTTP call, email or push inside a transaction, or before it commits → side effect before commit
- a module-level `Map`, `Set`, counter or flag → state outside the database
- locks on several rows, in an order that depends on the input → deadlock
- an expiry compared in JS (`expiresAt < now`) and not in the write → check-then-update on time

### 3. Prove or rate

For each candidate:

- **Timeline:** T1 and T2, step by step, until the bad result, with real names (`order 42`, `driver A`).
- **What breaks:** the rule, with its source.
- **Severity and confidence** (`SKILL.md`).
- **Options:** 1–3 fixes from `catalog.md`, the trade-off of each, and your recommendation.

A candidate that turns out safe goes to the note's "Safe, and why" list, with the guard that stops it: those show what
correct looks like. Proving a race with a real test is `fix` mode's job. Offer it; don't run it here.

### Show

Write the note (`notes.md`), then reply in chat:

```txt
Race hunt · <Feature> · 3 races (1 🔴, 2 🟠), 2 safe

| #  | Race                       | Kind             | Severity | Confidence |
| R1 | Two refunds pass the limit | limit on a total | 🔴       | Likely     |
```

Under the table, the top two races in 3–4 lines each: the two requests, the window (`file:line` → `file:line`) and what
breaks. Then the note's path and: **"Which one do you want to talk about? (`R1`, `R2` ... or `all`)"** Then stop.

The discussion and the decision follow "How a session goes" in `SKILL.md`.

## Design mode: `/race-conditions design <feature>`

For a feature that isn't built yet, so the guards go into the plan instead of a later fix.

- **Read** what exists: the plan, the issue (`gh issue view <n>`), the documented route in `docs/api/paths/`, the
  contract and the rules. With no plan, use the issue and the rules, and say so in one line.
- **Run steps 1–3 on the planned flow** instead of code. A window is a step that checks something before a later step
  writes it.
- **For each race, the guard the design needs** (`catalog.md`, "Choosing"), and every contract change it needs, as a
  proposal (`CLAUDE.md`, "Gaps in the contract").
- **Show** it like a hunt. When the discussion is over, offer to add the agreed guards to the plan as a `## Races`
  section after its edge cases. Write it only after a yes: the plan belongs to the skill that made it.
- **Mid-design:** check the warning in `SKILL.md` ("Rules") first.
