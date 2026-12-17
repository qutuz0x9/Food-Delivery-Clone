# The two ways to go

Shared by `feature-build` (build, extend) and `feature-test` (each level). After the questions, the You vs me table and
the plan, the user chooses who types the code. The questions are never skipped: design is always the user's.

| Reply | Who writes the code |
| --- | --- |
| `go-me` (or plain `go`) | the user writes their pieces or tests; Claude writes the rest |
| `go-me <pieces>` | the user writes only the pieces they name (by name or number, e.g. `go-me service, 3`); Claude writes the others too |
| `go-auto` | Claude writes everything; the user types no code |

Where another file says `go` without a name, it means any of these replies.

- **The choice is for this `go` only:** one feature build, or one test level. Every next `go` asks again.
- **End every plan with:** Reply `go-me` to write your pieces, `go-me <pieces>` to write only some of them, `go-auto` to
  let me write everything, or tell me what to change.
- `go-me <pieces>` with a name that isn't in the plan → ask. Don't guess.
- **Record it** twice: in the plan (`Go: go-me (service, 3)` or `Go: go-auto`), and as a dated Log line in
  `.learning/progress.md` (`2026-12-01 · go-auto · <feature>[, <level>]`). Do it right after the reply.
- **Two `go-auto` in a row** (the two newest `go` lines of the Log, features and levels together): before the next
  choice, say one line: "The last two were `go-auto`. Next one `go-me`?" Then accept any answer.
- **`go-auto` changes nothing else:** it doesn't allow committing, creating a branch, installing a package or starting a
  container. Those rules stay, and `main` still stops the scaffold.
- **Changing to `go-auto` after the work started** ("finish it for me"): that is the old override. The unfinished pieces
  are written by Claude and count as *skipped*, not as auto.

## What Claude does for an auto piece or test

1. **Write it completely,** following the agreed plan, `stack.md` and, for tests, the level's file. No `LEARN-TODO`
   marker and no `throw`.
2. **Stay inside the plan.** A decision the plan doesn't make → ask, don't invent.
3. **Review your own work,** because no one else does before the user reads it:
   - code: every check of `review.md` step 5, against plan sections 2, 3, 6, 7 and 8
   - tests: "Rules for every test" in `../feature-test/levels.md` and the level's rules
   - the **break check** for every auto test, and for the approval tests of every auto piece: as in
     `../feature-test/review.md` (a temporary copy). A test that stays green when its line is broken gets fixed.
4. **Second reviewer for sensitive code:** when the auto code touches auth, tokens, passwords, payments, orders, admin
   actions or personal data, launch the `security-reviewer` agent on its files. Give it the feature's vault folder: it
   writes its report there as `NN- (Security) <Feature> Review.md`, never in the repo. Add the note to the Overview's
   notes table and give the user its path. If it fails, say so. Fix every Priority 1 finding and every spec/code
   drift. A Priority 2 or Low finding is not fixed unless the user asks: add it to the vault's
   `Features/00- Security Priorities.md` as `../feature-ship/SKILL.md` (Build, step 8) says.
5. **Verify:** the type check, lint and all the tests of the feature pass. Nothing is expected to fail, with one
   exception: an auto test that finds a bug in a piece **the user wrote**. Leave that test red, don't touch the piece,
   and report it as the user's to fix, with hints. The level stays `open` until it is green. Database tests
   run only if `db-test` is up; otherwise ask the user to start it, and don't report them as passing.
6. **Report honestly** what was not run or not proved.

A foundation, an explain-back or a refresher planned for this feature waits for the next `go-me` feature. It stays as it
was.

## Notes

- **Build Log:** "The code worth reading" covers every auto piece (as many `###` as there are pieces, at most 10 lines
  of code each), because this is where the user learns it.
- **To-Do:** only the pieces the user kept. With `go-auto`, it is short: `## Before you start`, `## Read, in this order`
  (each file and method, and what to look for, as a checkbox), `## Own it` (a link to the round in `00- Questions.md`)
  and `## Finish`.
- **Test level note:** "My tests, in order" lists only the tests the user kept. With `go-auto`, it becomes
  `## Read, in this order`, then `## Own it` (a link to the round in `00- Questions.md`).

## Own-it check

About 10 minutes. It keeps code the user can't explain out of the project. Run by `/feature-build review` (auto pieces)
and `/feature-test review` (auto tests), or when the user simply answers.

1. **Three "why" questions** about the auto code of this feature or level, written right after the code, in
   `00- Questions.md` as `## Own it` (`## Own it - <level> tests` for a test level), one `###` each:
   - a decision: why is it here, or in this order?
   - a failure: what goes wrong at runtime if this line is deleted?
   - a trade-off: what is another way, and why not that one?
2. **The user answers from memory** after reading, in the file, and types `answered`. "I don't know" is an answer.
   Don't give the answers before that.
3. **Judge each one** `right`, `half` or `wrong` with a callout under the answer (`success`, `warning`, `failure`;
   `notes.md`). The callout gives the right answer in 1–2 lines, with the line of code that shows it. The hint ladder
   isn't needed here.
4. **Answers are required, right answers are not.** A missing answer keeps the feature or level open. With 2 or 3
   `wrong`, offer one second round with new questions; the result of the last round counts.
5. **Record:** `own-it 2/3` (a `half` counts as ½) in the Features row and the Log. The questions, the answers and
   the verdicts stay in `00- Questions.md`; a second round is a new `##` under the first.

## How auto counts

- **Auto is not skipped.** It was chosen openly, before the work started.
- **No approvals, no scores, no stage moves** for auto pieces and tests. "Last practiced" doesn't change, and a
  recurring mistake isn't removed by it.
- **The design round counts as usual:** its score and rating, and the design stage.
- **`user tests written`** counts only the tests the user wrote.
- The Features row says it: `go-auto, own-it 2/3`, or `go-me (2 of 4 pieces), own-it 3/3`.

## Final review of an auto feature

`final-review` is still required, and shorter:

- **No piece scores and no "correct version"** for auto pieces: the user wrote nothing to correct. Review the code
  again, and fix your own mistakes.
- **Overall:** the average of what the user did (the design round, their pieces, their approved test levels). With
  nothing but the design, write `<score>/10 (design only)`.
- **The note** keeps: Scores, To-Do check, `## What Claude wrote` (piece | why it is built that way, one line each),
  `## Own it` (the result and the weakest answer), What I learned, Progress.
- **CV Log:** say who did what, in the words of `cv-log`: the design is `designed`, the auto code is `assisted` with the
  own-it result as evidence, never `wrote`. Mixed features say it per piece.
