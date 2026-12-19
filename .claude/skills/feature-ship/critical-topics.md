# Critical topics

A feature's CRUD is the routine part: a field, a 404, a 400. A **critical topic** is the part where a mistake loses
data, leaks it, or lets a rule break quietly, or a pattern the project uses for the first time. The owner must
understand these deeply, so ship mode explains each one in its own note and proves every race. Plain CRUD gets no
note.

## Find them (step 1)

Go through every list. A topic counts only when this feature's code really has it: name the method and the lines.

- **Concurrency:** a read followed by a write based on it (check-then-act: count then insert, read the status then
  change it, read the old value for an audit row); a uniqueness check with no row to lock yet; two requests that
  change the same row or the same group of rows; a double submit.
- **Transactions:** writes to more than one table, or a write plus an audit row, that must commit or roll back
  together; anything slow or external that must stay outside the transaction.
- **Security boundaries:** who may call it and where that is enforced; reaching another user's data by changing an id
  (IDOR); a value the client controls that the server stores or trusts (a header, an id, a price); secrets in a
  response or a log.
- **Money and state:** amounts and totals, refunds, a status that may only move in certain directions.
- **First in the project:** a pattern no merged feature has used yet (the first `audit_log` write, the first raw SQL,
  the first file upload, the first state machine). Check with `git log` and a search of `src/`.

When nothing fits, write `Critical topics: none (plain CRUD)` in the plan, and skip every step below.

## In the plan (step 3)

Add `## Critical topics` after `## Errors`. One block per topic:

```markdown
### <n>. <Topic name> (<kind: concurrency / transaction / security / money-state / first>)
- **What can go wrong:** one concrete scenario with two requests, an attacker or a failure, in this feature's terms.
- **How the code handles it:** the technique (row lock, unique constraint, one conditional UPDATE, same `tx`,
  role guard) and where (`file` › method).
- **Proof:** the race test or the SQL experiment that will show it (see below).
- **Accepted risk:** what is still possible, and why it is accepted, or `none`.
```

An accepted risk is a decision: when the contract and the rules don't settle it, put it in `## Questions`.

## Prove every race (step 4)

A claim about concurrency is checked, not assumed:

1. **First choice: a `service-db` race test** in the repo, as `testing.md` says: start both calls with
   `Promise.allSettled`, then assert exactly one wins and the rows are right. It stays and catches a later regression.
2. **When a test can't show it** (the timing needs a pause between a read and a write, or the bad outcome is in a
   history such as `audit_log`), **a SQL experiment on `db-test`**: two `psql` sessions, one with `pg_sleep`, run
   once without the fix and once with it. Use a temporary row and delete it after. Never run it on the dev database.
   Keep the real output for the note.
3. The break check must remove the fix (the lock, the condition, the `tx`) and see a test fail. If only the SQL
   experiment shows the race, say so in the note's "Proof" section.

## One note per topic (step 5)

Write each topic as its own note in the vault's `04- Projects/Food Delivery Clone/03- Development/Explanations/`,
continuing its `NN-` numbering, named after the code (`13- Locking the City Row (lockById).md`). When an existing note
already explains the same technique (a row lock), link to it and explain only what is new in this feature.

Copy the frontmatter and callouts of the latest note in that folder. Sections, in order:

1. `> [!abstract] TL;DR`: two sentences, the problem and the fix.
2. `> [!todo] After this note you can`: 2–3 skills, plus **Builds on:** links to the notes it assumes.
3. `# EXPLANATION`
   - `## What is it & why does it exist?`: the rule at risk, in this feature's terms, with one analogy.
   - `## How does it work?`: a `sequenceDiagram` of the bad timeline, the **real output** without the fix, then the
     same with the fix; the code in the order it runs (real excerpts, at most 10 lines each); why the order of the
     lines matters; one `> [!mistake]` callout for the most likely wrong idea.
   - `## What it does not prevent`: each accepted risk with a small diagram, and the full fix that was not chosen.
   - `## When to use it (and when not to)`: a table of situations in this project.
4. `# CHECK MYSELF`: 3–5 `> [!question]-` callouts with answers, built on this code.
5. `# WHAT DID YOU MISS?`: the 3–5 points a reader is most likely to get wrong.
6. `# CONNECTS TO` and `## 📖 Official Docs`: only notes that exist, and the official docs pages used.

Then link every topic note from the ship report's "Critical topics" section and from the Overview's notes table.
