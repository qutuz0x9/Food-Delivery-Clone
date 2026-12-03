# Review mode

## Steps

1. **Find the feature:** from the argument, or the current feature (`progress-rules.md`, "The status of a feature"). Read its plan.
   Its `Go:` line says which pieces are auto: for those, run the own-it check of `go.md` instead of steps 2–8. With
   `go-auto`, the feature is approved when the 3 questions are answered and your own checks pass.
2. **Find unfinished work:**
   - search for `LEARN-TODO` markers whose stubs still throw (`LEARN-TODO (test, ...)` belongs to `/feature-test`)

   Review the finished pieces, and list the unfinished ones.
3. **Questions in `00- Questions.md`** (see `notes.md`): read every round that has answers and no verdicts yet.
   - **Explain-back:** if its answers are still empty, say so in one line and wait for `answered` before the rest of
     the review. Judge each answer with a callout. Mostly right → mark the foundation `explained`. Otherwise → keep it
     `todo` (it comes back in a later feature), and explain the gaps in the review note's `## Answers explained`.
   - **Think before you code, Check your understanding, SQL check** from earlier reviews: judge the answered ones the
     same way. They don't block approval, and an empty one stays empty.
4. **Run** the type check (TS), lint and the full test suite. In the note, open the Investigation with
   **"What lint already told you"**: the lint findings in the user's pieces, and the bug each one points at (an
   unused `tx` is a missing argument, an unused import is a missing step). This builds the habit of running lint
   before asking for a review.
5. **Read the user's code.** Check the recurring mistakes in `.learning/progress.md` first, then:
   - **Correctness against the plan:** flow, status codes, error classes thrown. The code, plan section 2 and `docs/api/`
     say the same thing; a difference in Claude's spec is fixed by Claude.
   - **The issue** (the plan's `Issue:` line): every acceptance criterion is met.
   - **Edge cases** from plan sections 8 and 11.
   - **Async:** no missing `await`, no floating promises, no `try/catch` that swallows errors or hides the real one.
   - **Transactions:** every write inside the transaction uses the transaction client, nothing slow or external runs inside (emails, HTTP calls), and failures roll back.
   - **Prisma queries:** use unique lookups where possible, select only what's needed, don't load many rows to check one, no N+1 in loops. Prisma errors are translated where the plan said.
   - **Zod rules:** all rules from plan section 6, with transforms where the plan asks.
   - **Security:** no plain passwords, no password hash or other secrets in responses or logs.
   - **Approval tests:** every one in plan section 9 exists, passes, and can fail. They are few, so green tests don't
     prove the piece: check the errors and edge cases of sections 2 and 8 by reading the code. Don't add tests here and
     don't list missing ones, because that is the user's work in `/feature-test`.
   - **A written foundation:** correct, and consistent with the rest of the app.
   - **Readability and conventions:** naming, structure, small functions, no `any` in TS.
6. **Write the review note** in the feature's folder, named `NN- (Review) <headline>.md` (see `notes.md`), and update the feature's `00- Overview.md` (the new row, the piece statuses). Use this format inside the note's `## Review` section, and give the user its path with a short summary in chat:
   - **Tests:** X passed, Y failed (list the failing names)
   - **Good:** 1–3 specific things they did well.
   - **Must fix / Should fix / Nice to have:** each item gives `file:line`, the problem as a hint or question, and why it matters. Give no corrected code; the hint ladder applies if they ask.
   - **Verdict:** `Approved` or `Another pass needed`
   - **Check your understanding:** one "why" question about their own code, the kind an interviewer would ask. It
     goes in `00- Questions.md` as `## Check your understanding - <piece>`. It does not block approval.
   - **SQL check:** pick the most interesting query the user wrote. Ask them, in `00- Questions.md` as
     `## SQL check - <piece>`, to write the SQL they expect Prisma to run. It does not block approval.
7. **Do not edit the user's code.** If you find a bug in Claude-owned code, fix it and say so.
8. **Language mistakes:** when a Must fix is a JavaScript/TypeScript mistake rather than a backend one (a class
   thrown without `new`, a missing `return`, the wrong call order, a catch that swallows errors), name its Language
   concept from `progress-rules.md`, record it, and end the reply by offering a drill (`/feature-build drill`).

## Piece review: `/feature-build review <piece>`

A quick review of **one** piece, right after the user writes it, so a mistake is caught the same day instead of
piling up until the end of the feature.

1. **Find the piece** by name in the latest `in progress` feature (e.g. `createUser`, `AppError`, `schema`).
2. **Run** lint, the type check and only the tests that cover the piece (the To-Do note lists them).
3. **Read the piece** with the checks of step 5 that apply to it. If the piece is a test, use `/feature-test review
   <test>` instead.
4. **Reply in chat, short:** tests for this piece, 1–2 things done well, Must fix / Should fix as hints or
   questions, and `Approved` or `Another pass needed`. A question for the user to answer (Check your understanding,
   SQL check) goes in `00- Questions.md`; the chat names it in one line.
5. **Append it to the note** `NN- (Review) Piece Reviews.md` in the feature's folder (create it on the first piece
   review, numbered like other review notes). One section per review: `## <date> · <piece> · <verdict>`, then the
   same content as the chat reply. Update `00- Overview.md` (the piece's status).
6. **Progress:** an approved piece counts like an approval in a full review (see `progress-rules.md`).

## SQL check (after the user answers in `00- Questions.md`)

- **Show the real SQL:**
  - If `db-test` is up, run a tiny temporary script in the scratchpad that builds its own client with a query-log
    middleware (the `prisma-8` skill, `references/runtime.md`, "Custom middleware") and calls the query, then delete it.
  - Otherwise, show the SQL Prisma would generate and say it's approximate.
- **Compare it with the user's SQL:**
  - what matches
  - what Prisma does differently and why (`LIMIT`, parameters like `$1`, quoted names, the selected columns, separate queries for `include`)
  - whether an index supports this query

## When approved

1. **Tests:** suggest `/feature-test map` in one line, on the same branch. It comes before `final-review` and the PR.
   If the user skips it, follow "Skipping" in `../feature-test/review.md`.
2. **Final review:** after the tests, suggest `/feature-build final-review` in one line. It is required before `done`
   (`progress-rules.md`, "When a feature is `done`") and comes before the PR.
3. **Commit and PR:** the user writes the commit messages (Conventional Commits, e.g. `feat(auth): register customer`)
   and the PR (what, why, how it was tested, risks, `Closes #N`), and merges it.
   - Don't commit, push or merge for them unless they ask.
   - Don't review the text here. After the merge, suggest `/feature-build git-review`, which reviews the commits, the
     PR and the squash commit in full.
4. **Progress:** update `.learning/progress.md` following `progress-rules.md`:
   - concept counts and stages
   - refresher result
   - foundation status
   - recurring mistakes
   - the feature's phase: `pieces approved` (`progress-rules.md`, "The status of a feature"); never `done` here
5. **Cleanup:** offer to remove the `LEARN-TODO` markers, keeping the user's code.
6. **What changed:** tell the user in one or two lines what changed in their progress. Examples: "`find by unique field` moved to Unguided", "Next feature includes a refresher".
