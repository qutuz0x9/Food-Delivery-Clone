# Test notes

The vault, the feature folder and the format of every note are in `.claude/skills/feature-build/notes.md` ("Where" and
"Format (all feature notes)"). Follow them. The notes sit in the **same feature folder**, next to the ones of
`feature-build`, and each one takes the folder's next free number when it is written.

| Note | Written when |
| --- | --- |
| `00- Questions.md` | already there from `feature-build`; created here only for a feature that has none. Every round of questions goes in it (`../feature-build/notes.md`, "00- Questions.md") |
| `NN- Test Design.md` | only for a feature that has none: by the `test-designer` agent, in the Cases step |
| `NN- Test Map.md` | at the end of the map |
| `NN- Unit Tests.md` · `NN- Integration Tests.md` · `NN- E2E Tests.md` | one per level that is needed: created before "Reply `go`", then filled step by step |

There is **one note per level**: its plan, its to-do and its reviews are sections of it. A level that is `not needed`
or `skipped` gets no note; its line in the Test Map says why.

After each step, update `00- Overview.md`: the note's row, the status (`testing: unit`), the timeline, what's next.
Rewrite only what changed.

One note is shared by all features: `03- Development/Features/00- Test Checklist.md` (below).

## NN- Test Map.md

`type/comparison`, tags `topic/testing` and `concept/testing`. Short: one screen. Sections, in order:

1. A `>[!Note]` callout: the date, the feature, the plan's path in the repo, links to the Overview and the Test Design.
2. `# <Feature>: Test Map`
3. `## Levels`: level | needed? | why | state | link to its note. Updated whenever a level changes state.
4. `## Cases`: # | case | my level | Claude's level | verdict | why, in one short sentence | proved by.
5. `## No test`: case | why that is safe.
6. `## The map as a picture`: one Mermaid `flowchart LR` from the request to the database, with a `subgraph` per needed
   level around the parts its tests really run. Follow the Mermaid rules in `feature-build/notes.md`.

## The level notes

`NN- <Level> Tests.md`, `type/study-guide`, tags `topic/testing` and `concept/testing`. Sections, in order:

1. A `>[!Note]` callout: the date, the feature, links to the Test Map, the Overview and the earlier level's note.
2. `# <Feature>: <Level> Tests`
3. A `>[!Summary]` callout: the state, the plan rating, the score when closed, and the carry-forward line.
4. `## What I got wrong, explained`: my answers and their verdicts are in `00- Questions.md` (rounds
   `<Level> tests - Part 1` and `Part 2`). This section explains only the answers judged `warning` or `failure`, one
   `###` each, in the shape of the Design Review note (`feature-build/notes.md`, "03- Design Review"): Claude's answer,
   then a **Full Explain**. A must-fix item also shows the bug that would pass unseen: the broken line, and why the
   test stays green. Never quote my answers.
5. `## Before I start`: checkboxes for the commands that must run first. "Nothing" is a fine answer for unit tests.
6. `## My tests, in order`: filled after the scaffold. One line on which to start with and why. Then one `###` per
   test, named in plain words, with:
   - `- [ ] Done`, to tick when the test is approved.
   - **Where:** the file, the `describe`, the test name, its kind and stage.
   - **Goal:** one or two sentences: the bug this test stops.
   - **Steps** (Guided only): arrange, act, assert, each in words, not code. At the assert step, name what must be
     true and what must not have happened.
   - **What you need:** the helpers and factories to use, the error class, and the example test to read (file and
     name). Never the assertion itself.
   - **Run:** the exact command.
   - **Break it:** break the code, see the test fail, read the message, then undo the change and check that
     `git diff` shows only your test. Guided: name the line to break. Unguided: the user chooses it.
   - **Done when:** it is green, it fails when the line is broken, and lint is clean. Then
     `/feature-test review <test>`.
7. `## When I'm stuck`: say "hint for `<test>`"; ask "how do I call `<API>`?" for a free example; paste a failing test
   to get it explained (not fixed).
8. `## Reviews`: one `### <date> · <test> · <verdict>` per review, newest first: the run, the break check, the good
   things, the hints. Never corrected code.
9. `## Level result`: filled when the level closes. The score and what made it (item | score | reason), the coverage
   (cases with a test / all cases of the level), what got better, what is still weak, the carry-forward line, the
   tests Claude wrote (names only), and a link to the "why" question in `00- Questions.md`.

With `go-auto`, sections 6 to 8 become `## Read, in this order` and `## Own it`, a link to the round in
`00- Questions.md` (`../feature-build/go.md`, "Notes").

Never write the code of a test the user still has to write.

## Test Checklist

`03- Development/Features/00- Test Checklist.md`, `type/study-guide`, tags `topic/testing` and `concept/testing`. The
user's own misses, as questions, to reread before the next plan. It works like the Design Checklist.

- **When:** created after the first You vs me table; updated after every table and every closed level.
- **Shape:** grouped as `## Map`, `## Unit`, `## Integration`, `## E2E` and `## Writing any test`. Each item is a
  **question** with where it came from:
  `- [ ] Does my filter test have a row that must not match? (Get Customer Profile: soft delete)`
- Don't repeat an item; add the new feature's name to it. When the user gets it right later, add `✅ <feature>`.
