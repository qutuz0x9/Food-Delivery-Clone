# Review and check modes

## Review one test: `/feature-test review <test>`

Right after the user gets a test green. Reply in chat, short, and append it to the level's note.

1. **Run** lint, the type check and that test (a database test only if `db-test` is up; otherwise ask the user to run
   `npm run test:db:up`). Keep the real output.
2. **Break check.** A test is proved only when it fails for the right reason.
   - Ask the user first: "Which line did you break, and what did the test say?" The level's note told them to do it. If
     they didn't, ask them to do it now, and wait.
   - Then verify it yourself **in a temporary copy, never in the user's files**
     (`../feature-build/stack.md`, "Temporary copy"; delete it at the end). Break the line of plan section 12
     ("Breaks when") and run only that test. Restore it, then break one more line the test should protect.
   - **A compound condition** (`&&`, `||`) holds several rules: break each part alone, not only the whole line. Run these
     against the whole test file, because another test may protect that part.
   - The test must fail on its own assertion, not on a type error or a crash in `setup()`.
   - Still green → it is a Must fix. When the type check catches that same break, it is a Should fix, because the
     compiler protects the line until someone adds a `!` or an `as`.
3. **Read the test** against "Rules for every test" in `levels.md` and the rules of the level's file. Also:
   - The level, the kind and what is fake match the plan.
   - The name promises what the assertions check.
   - `.rejects` gets a promise, and the `expect` is awaited.
   - The fake doesn't just return what the test asserts.
4. **Reply:** the run, the break check (line broken → what the test said), 1–2 good things, Must fix / Should fix as
   hints with `file:line`, and `Approved` or `Another pass needed`. No corrected code.
5. **A real bug found by a test:** praise the test. If it is in the user's code, it is theirs to fix, with hints;
   then run `/feature-build review <piece>` on the fix (it doesn't change the piece's earlier approval), and add a Log
   line `bug found by my test: <bug>`. If it is in Claude's code, fix it and say so. Never change the test to hide it. The
   level can't close while it is red.
6. **Progress:** count the approval as `../feature-build/progress-rules.md` says ("Tests"). Update `user tests written`.

Don't edit the user's tests.

## Close a level: `/feature-test review`

With no test name: review the tests of the current level that aren't approved yet, as above. When each of the user's
tests of the level is approved, or skipped because Claude wrote it at their request, close it.

**`approved` needs at least one test the user wrote.** If Claude wrote all the tests the user had kept ("write it for
me"), the state is `skipped (written for me)`, with no score. When the user had none to write because every concept is
graduated, it is `approved (<plan score>/10, plan only)`.

**A `go-auto` level** has no tests of the user to review. Run the own-it check (`../feature-build/go.md`), then steps 1
to 3, 5 and 8 to 10, with no score. Its state is `auto (own-it <n>/3)`. A `go-me <tests>` level is closed as usual, with
the own-it check for its auto tests before step 6.

The steps:

1. **Coverage:** launch the `test-designer` agent with phase `review`, the level, the plan path, the level's test files
   and the test output. Its `USER HINTS` become Must fix / Should fix items. Its `FULL LIST` stays hidden, for the hint
   ladder. A Must fix here means the level isn't closed yet.
2. **Case coverage:** every case the map gave to this level has a test, or a reason in "No test".
3. **Claude's tests:** write the ones marked `Claude, after approval` or `Claude, auto`, the agent's `CLAUDE GAPS`,
   and the `NEW CASES` of this level the user agrees to (the ones of another level: `plan.md`, "When a case moves or a
   new case appears"). Run the break check on each one too.
4. **Cleanup:** remove the `LEARN-TODO (test, ...)` markers of this level.
5. **Final run:** type check, lint and the level's command. Report the real counts.
6. **Score** the level (below), and one "why" question an interviewer would ask about these tests, in
   `00- Questions.md` as `## <Level> tests - Why`. Judge it when the user answers, with a callout.
7. **What changed:** 2–4 lines. What got better since the last level or feature, what is still weak, and one **carry
   forward** line: the habit to use in the next level.
8. **Write it:** the "Level result" section of the level's note, the checklist, the Overview, the level's state in plan
   section 12 and in the Features row (`unit approved (8.3/10, 3 mine)`), and a Log line. When no level is `open` any more,
   the phase becomes `tests closed` (a `done` feature keeps `done`).
9. **Commit:** the user writes it, e.g. `test(customers): cover the profile's failure paths`. Don't commit for them
   unless they ask.
10. **Next:** the next open level, or `/feature-build final-review` when none is open (the PR for a merged feature).
    Suggest stopping here for the day when the level took long. Don't start the next level by yourself.

### Level score

The average, with one decimal, of:

- **the plan:** Strong = 9, OK = 7, Needs work = 5
- **each of the user's tests,** from its **first** review, because that shows what they can do alone. Start at 10: −2
  for each Must fix, −0.5 for each Should fix, −1 for hint level 3, at most 5 with hint level 4.

Tests Claude wrote at the user's request are skipped or auto: not scored, and said so next to the score.
`final-review` uses these scores as they are.

## Skipping

Any level, or a whole feature, can be skipped. First offer the smallest useful version once: the one test of the level
that matters most. If they still skip:

- **A level:** its state is `skipped (<reason>)`, in plan section 12 and in the Features row, with a Log line. Claude
  writes the tests of that level's cases, and they count as *skipped*.
- **The whole feature, with no map:** Claude makes the map alone, from plan sections 2 and 8, writes it in the plan and
  writes the tests of its levels. They count as *skipped*, and the row gets `tests skipped (<reason>)`.
- Either way, the phase becomes `tests closed` when no level is `open`.

## Check: `/feature-test check [feature]`

An on-demand check of all levels, at any step. It writes no note and changes no progress.

1. **Find the feature** and read its plan.
2. **Launch** the `test-designer` agent with phase `check` and the plan path. It reviews the tests when the feature has
   some, and the plan's cases when it doesn't.
3. **Reply in chat, short:** the coverage table or the `COVERED` list, then the hints. Keep the `FULL LIST` hidden,
   unless the user asks for the answers.
4. **Claude gaps:** list them, and offer in one line to fix them. If the feature has no map yet, offer
   `/feature-test map` instead, so the user gets to write them.
