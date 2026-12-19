# Map and level loop

The map runs once per feature. The level loop runs once for each level the map needs.

## Map: `/feature-test map [feature]`

Order: Read → Cases (only when missing) → Map questions → Hints → You vs me → write the map. About 5 minutes of the
user's time. It creates no test.

### Read

Do this silently, then tell the user in 2–3 lines what you found.

1. **The plan:** `.learning/plans/<feature-slug>.md`, or for a feature built in ship mode `01- (Plan) <Feature>.md` in
   its vault folder. Sections 2 (errors), 3 (rules, decisions), 6, 7, 8 (edge cases)
   and 9 (approval tests).
2. **The Test Design note** in the vault feature folder, if it exists: the agreed cases.
3. **The code** of the feature, all layers, and its existing tests. Run `npm test` and keep the real counts. Run
   `npm run test:db` only if `db-test` is already up.
4. **The progress file:** the stage of each test concept, recurring mistakes about tests.
5. **The Journeys table** in the progress file, and **the Test Checklist** in the vault, if it exists (see `notes.md`).
6. **The branch:** the current one. If it is `main`, say now that the user will need one before the first `go`.

Then make the **case list**: every error in plan section 2 and every case in section 8, numbered `C1`, `C2`, ... with
no duplicates. Mark a case `proved` when an existing test already proves it (say which test). The rest are `open`.
Prepare your own map now and keep it hidden until the You vs me table.

**No plan** (a feature built without the design, e.g. `List cuisines`): say so and ask before going on. Then write a short
`.learning/plans/<feature-slug>.md` from what exists, with its title, the `Notes:` line and sections 2 and 8 only, taken
from the code, `docs/api/`, the contract and `domain-rules.md`. Create the vault folder with its Overview if it is
missing. Then go on with the Cases step.

**Few open cases.** Features built before this skill have Claude's full tests. With fewer than 3 open cases, say so and
list them, then offer two choices: plan the open cases and one E2E journey that includes this feature, or keep this
skill for the next new feature. Wait for the answer.

### Cases (only when the feature has no Test Design note)

For an `extend` feature, ask only about the change, and about old behavior the change could break.

Ask for the cases first, in `00- Questions.md` (`../feature-build/notes.md`) as `## Tests - Cases`. Create the note
if the feature has none.

- The user lists every case they can think of, one per line, from memory, with the expected result, then types
  `answered`. Give the same four thinking prompts as `feature-build/build.md`, Edge cases. Don't show plan section 8
  yet.
- Then launch the `test-designer` agent with phase `design`, the plan path, the user's list, the vault feature folder
  and the note's file name (`NN- Test Design.md`, the folder's next free number).
- Put its `HINTS` under the user's list as a `> [!tip] Hints` callout; in chat, say how many cases it covers. The
  user adds cases once under `**My revision:**`, or says `done`. Keep the `FULL LIST` hidden until then.
- The case list is then the plan's cases, the user's cases and the agent's list, without duplicates. Show the cases only,
  never the levels or expected results the agent gave. Add the new ones to plan section 8, and fill the note's "All
  cases" section.

### Map questions

In `00- Questions.md`, as `## Tests - Map`: the open cases as a numbered list and the level table of `levels.md`
("The three levels"), then these questions, one `###` each. In chat, one line says the round is waiting:

1. For each case: `unit`, `integration`, `e2e` or `none`? A few words of reason each.
2. Which levels does this feature need, and which ones not? Why?
3. Does this feature **complete** a user journey, or is it only one step of it? Which journey?

### Hints and You vs me

At most 3 hints, as short statements that point at where to look, never at the answer, in a `> [!tip] Hints` callout
under the answers. The user may revise once under `**My revision:**`, or say `done`. Then compare, with the verdicts of
`feature-build/build.md`: a callout under each answer in `00- Questions.md` (for question 1, one line per case whose
level differs), with a `Why` link to the Test Map note. In chat: the cases you moved, one line each. Agree on the
map.

- **E2E** is needed only when the feature completes a journey that matters to the business. Otherwise it is
  `not needed (step of <journey>)`. Every feature that is a step updates the **Journeys** table in
  `.learning/progress.md` (`progress-rules.md`, "Journeys"); create the table the first time.
- A level with no open case is `not needed (<reason>)`. Any level can be, unit too: a service that only passes data on
  has nothing to prove with fakes.

### Write the map

Append to the plan file found in step 1 (the vault plan for a ship feature, else `.learning/plans/<feature-slug>.md`):

```markdown
## 12. Tests (feature-test)

Branch: <branch>
Levels: unit <state> · integration <state> · e2e <state>

| # | Case | Level | Why this level | Proved by |
| --- | --- | --- | --- | --- |

**No test:** case, and why that is safe.
```

Write the `Test Map` note, add the checklist items (see `notes.md`), and set the phase
`testing` and the levels in the Features row of `.learning/progress.md` (no level needed → phase `tests closed`). End with the next command, e.g. "Next: `/feature-test unit`".

### When a case moves or a new case appears

A level may find that a case can't be proved there, and the agent or a test may find a new one. Never drop it: add or
move its row in the map (`added <date>` or `moved from <level>`), in the plan and in the Test Map note, and tell the
user in one line. Then look at the level it belongs to:

| Its level is | What happens |
| --- | --- |
| `open` | it is one more case of that level |
| `not needed` | the level becomes `open`, and the phase goes back to `testing`. Finish the current level first; a reopened **earlier** level comes before the next one |
| `approved`, `auto` or `skipped` | the level stays closed and keeps its score; Claude writes the test (`Claude, late`). A security, money or data-loss case is offered to the user first, as one extra test |

## Level loop: `/feature-test unit | integration | e2e`

Order: Open → Questions → Hints → You vs me → wait for `go-me` or `go-auto` → Scaffold → the user writes (`go-me`) →
review → close (`review.md`).

### Open

1. No map yet → run the map first.
2. An earlier level is `open` → say so and stop (the locked order in `SKILL.md`).
3. This level is `not needed` → give the reason, and go on only if the user wants it anyway.
4. Read the level's file (`unit.md`, `integration.md` or `e2e.md`), the code its cases touch, and the last level's
   "carry forward" line. Quote that line and the 1–2 checklist items of this level in the first message.
5. A refresher is due at this level (`progress-rules.md`, "Tests") → say so; one test of the list must be of that concept.
6. Prepare your own answers now, and keep them hidden until the You vs me table.

### Questions

The questions are in the level's file. They go in `00- Questions.md` in **two rounds**: `## <Level> tests - Part 1`
(questions 1–3), then `## <Level> tests - Part 2` (questions 4–5 and the test list), one `###` per question. The user
answers in the file and types `answered`; the chat only says which round is waiting.

- The first round's chat line adds: about 10 minutes, short answers are fine, "I don't know" is a fine answer, `skip`
  leaves a question empty, `back` means an earlier answer changed.
- Each round shows the level's open cases under its `##`, and nothing judges an answer before the comparison.
- The second round also asks for the **test list**, at most the limit in `SKILL.md`, in the order the user wants to
  write them: the name, as `it("...")`, and the line of code that, if deleted, must make it fail.

### Level hints

At most 5 hints, as short statements, the most important first. Each one points at **where** to look or **what kind**
of thing is missing. It never gives the answer, and it is never a question.

- Good: `[Fakes] Your repository test fakes the one thing that enforces this rule.`
- Good: `[Assert] Two of your failure cases check the error and nothing else.`
- Bad (gives the answer): `Use a deleted row for C4.`

They go in a `> [!tip] Hints` callout under the answers they are about. The user may revise once under
`**My revision:**`, or say `done`. The revised answers are the ones compared.

### Level You vs me

Judge every answer, and every test in the list, with a callout under it in `00- Questions.md`
(`../feature-build/notes.md`, "Verdicts"). A `warning` or `failure` links to its explanation in the level note's
`## What I got wrong, explained`. In chat: the rating, the must-fix gaps one line each, and the two paths.

A **must-fix gap** is any of these:

- a security, money or data-loss case of this level with no test
- a kind that cannot prove the case (see `levels.md`)
- an assertion that would still pass when the code is broken
- a failure path that never checks that nothing was saved, or that the next step never ran
- a rule of the level's file that the plan breaks

**Rating:** **Strong** = no must-fix gap. **OK** = 1–2. **Needs work** = 3 or more.

Then append to plan section 12, and write the level's note and the checklist items (see `notes.md`):

```markdown
### <Level> (rating: <rating>)

Go: <go-me, go-me (tests) or go-auto; added after the choice>

| # | Case | Kind | Test (file › describe › it) | Must be true | Must not happen | Breaks when | Written by | Stage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
```

`Written by` is `Exists` (an approval or older test), `You`, `Claude, after approval`, `Claude, auto` or
`Claude, late`.

If the level needs a setup the project doesn't have (see the level's file), say in one line what would be added.

Give the note's path, then end with the choice from `../feature-build/go.md`: **Reply `go-me` to write your tests, `go-me <tests>` to
write only some of them, `go-auto` to let me write the whole level, or tell me what to change.**

**Stop here.** Create no test file before the user approves.

### Scaffold (after `go-me` or `go-auto`)

The steps below are for `go-me`. The tests the user didn't keep are auto: follow `../feature-build/go.md`. Write them
now for `go-auto`; for `go-me <tests>`, write them after the user's tests are approved, so they give no answers away.

1. **Branch:** run `git status` and `git branch --show-current`. If there are uncommitted changes that don't belong to
   this feature, stop and ask. Never create a branch. On `main`, stop and give the user the command, then wait:
   `git switch <branch>` for a feature that isn't merged yet, `git switch -c chore/test-<feature-slug>` for a merged one,
   or `/team-lead start <issue>`.
2. **Missing setup:** ask, then add it as the level's file says. It is project code, so it gets its own commit.
3. **Helpers:** the factories and `setup()` functions the user's tests need, reusing the ones in the test files. They
   hold no assertion and no case.
4. **Example:** when the user has never written a test of that kind and no existing test shows it, write one complete
   test of an easy case that isn't theirs.
5. **The user's tests:** in the right `describe`, in the order of the list:

   ```ts
   // LEARN-TODO (test, guided): rejects a suspended account
   it.todo("rejects a suspended account");
   ```

6. **Verify:** the type check, lint and the level's test command. Everything is green, and the user's tests show as
   `todo`.
7. **Notes and progress:** fill "My tests" in the level's note, update the Overview, add a Log line with the rating.
   Keep the progress file's own layout.
8. **Report briefly:** the note's path, the tests in order with their stage, which one to start with, the run command,
   and "When one is green, run `/feature-test review <test>`."
