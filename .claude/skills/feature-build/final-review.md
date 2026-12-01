# Final review mode

`/feature-build final-review` closes a feature, and **every feature needs it** before it can be `done`
(`progress-rules.md`, "When a feature is `done`"). It is the one mode that **shows solutions**: the user gets a score,
the correct version of every step, and a full implementation and guide for anything they didn't finish. The user
types the fixes themselves, so **never edit the user's files** in this mode.

Use `/feature-build review` while the user is still working (hints only). Use this mode when they ask for the
final review, or when every piece is attempted.

**Tests first:** if the phase is before `tests closed`, say so and suggest the next command (`/feature-build review` or
`/feature-test`), because this mode shows solutions. Go on only when the user says to skip the tests, and record the skip ("Skipping" in `../feature-test/review.md`).

## Steps

For auto pieces, follow "Final review of an auto feature" in `go.md`.

1. **Find the feature:** from the argument, or the current feature (`progress-rules.md`, "The status of a feature").
   Read its plan, its To-Do note and its earlier review notes.
2. **Check the To-Do:** for every checkbox in the To-Do note, decide `done`, `partly` or `not done`, with the
   evidence (a test, a file and line, a command result). Don't trust the ticks; check the code.
3. **Run everything:** the type check, the full test suite and lint. Keep the real output.
4. **Build the correct version of every piece in a temporary copy, never in the user's files:**
   - Make and later delete the copy as in `stack.md`, "Temporary copy".
   - In the copy, fix what is wrong and implement what is missing. Keep the user's structure and names wherever they
     were fine, so the difference is only the fix.
   - Run the type check, the tests and lint in the copy. Every correct version shown must pass there.
   - For code no test covers (repository queries, error translation), check it on `db-test` inside `withRollback`, never
     on the dev database. When `db-test` isn't up, ask for it, or say plainly that it is unverified.
5. **Score each piece** with the rubric below, and the design round.
6. **Write the final review note** (see "The note" below) in the feature's folder.
7. **Progress:** update `.learning/progress.md` (see "Progress"), and the feature's `00- Overview.md` (scores,
   status `final-reviewed (<score>/10)`, what's next).
8. **CV Log:** run the `cv-log` skill in `feature <name>` mode (it lives in `~/.claude/skills/cv-log`), so what this
   feature taught is recorded with the scores of this review as evidence. Give it the paths of the Test Map and the level
   notes too, because it doesn't look for them, and the ownership of each part in its own words: `wrote` (the user's
   approved pieces and tests), `designed` (the design and the test plans), `assisted` (auto or skipped code). If the skill isn't installed, skip this
   step and say so in one line.
9. **Report briefly in chat:** the note path, the overall score, the scores table, the 3 fixes to type first, and the
   new CV Log items in one line.

## Scoring rubric

Score every piece the user owned (core pieces and the foundation) and the design round, each out of 10. The same rubric
every time, so scores can be compared across features. Each approved test level adds its own score from `/feature-test`
as it is; don't score its tests again.

| Start at 10, then | Deduction |
| --- | --- |
| each **Must fix**: a bug, a missing required step, a contract mismatch, an unfinished part | −2 |
| each **Should fix**: works, but wrong practice, misleading message, convention broken | −0.5 |
| hint level 3 (pseudo-code) used on this piece | −1 |
| hint level 4 (solution) used on this piece | the piece scores at most 5 |

- Count the same bug once per piece, even if it appears on several lines.
- **Nice to have** items cost nothing.
- Minimum 1 when some part of the piece works, 0 when nothing works.
- Parts Claude wrote at the user's request are **skipped** or **auto**: not scored. Score only the user's part, and say
  so.
- **Test levels** that are `skipped` aren't scored, but the note says so next to the overall score. `not needed` levels
  cost nothing.
- **Design round:** Strong = 9, OK = 7, Needs work = 5. Adjust by one point when the rating hides a clear strength or
  weakness, and say why.
- **Overall:** the average of all scores, with one decimal. Then one line: what the score means and the single most
  important thing to improve.

## The note

`NN- (Final Review) <Feature>.md` in the feature's folder, continuing its numbering. Frontmatter: `type/study-guide`,
`Date: <today>`. Sections, in order:

1. A `>[!Note]` callout: what this is, the date, links to the To-Do and the earlier reviews, and "my files were not
   changed: I type the fixes myself".
2. `# <Feature> Final Review`
3. A `>[!Summary]` callout: the overall score, what it means, the 3 most important lessons.
4. `## Scores`: piece | score | the main reasons in one line. The overall score in the last row.
5. `## To-Do check`: every To-Do item | `done` / `partly` / `not done` | evidence.
6. `## Piece by piece`: one `###` per piece, in To-Do order, each with:
   - **Score** and the deductions that made it.
   - **What I wrote:** a short real excerpt of the user's code.
   - **What's right:** the real strengths.
   - **What's wrong:** each problem, and what goes wrong at runtime because of it.
   - **The correct version:** the full corrected code from the verified copy, with the changed lines marked by a
     `// ← changed` or `// ← new` comment.
   - **Why:** one short paragraph per change.
   - For an unfinished piece, title the block **Not done: here is the implementation**, and add a **Guide**: the
     steps in order, one line each, so the user can type it and understand each line.
7. `## Type the fixes`: a checklist in the order to apply them, each with its file and the test that turns green.
   End with the verify commands and their goals (all tests passing, type check, lint).
8. `## What I learned`: 3–5 lessons for the next feature, and the interview questions this feature prepares for.
9. `## Progress`: what this review recorded in `.learning/progress.md`.

## Progress

Count honestly, per concept and per foundation, following `progress-rules.md`:

- A concept the user got right with hint levels 1–2 at most → one **independent** approval at its stage, unless a
  `review` of this feature already counted it. Never count a concept twice for one feature.
- A concept the final review had to correct → **assisted**.
- A concept the final review had to implement because it was missing → **skipped**.
- A foundation is `written` when the user wrote it and it was correct or only needed Should fixes. If parts were
  skipped, write that next to it.
- Set the feature's status to `final-reviewed (<overall>/10)`, and tell the user what is left before `done`
  (`progress-rules.md`): usually typing the fixes, then the commits, the PR and the merge. After the merge, suggest
  `/feature-build git-review`.
- Keep recurring mistakes that the review still found.
