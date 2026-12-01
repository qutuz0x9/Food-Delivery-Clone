# Progress rules

The user's progress lives in the project at `.learning/progress.md`. Create it from the template below if it's missing. Track **concepts, not layers**, so learning carries across features.

## Counting

- **Independent:** approved in review, using hint levels 1–2 at most.
- **Assisted:** the user used hint level 3 or asked for the solution. It doesn't count toward stage moves.
- **Skipped:** Claude wrote it at the user's request, after the work started. Not counted.
- **Auto:** the user chose `go-auto`, or left the piece out of `go-me <pieces>`, at the end of the plan. Not counted, and
  not a skip (`go.md`, "How auto counts").

## Core concept stages

| From → to | Rule |
| --- | --- |
| Guided → Unguided | after 2 independent approvals at Guided |
| Unguided → Graduated | after 2 independent approvals at Unguided |
| Graduated → Unguided | after a failed refresher (assisted, or a Must fix about that concept). Reset its Unguided count to 0. |

- **A strong solo** counts as one independent Unguided approval for each concept clearly done well. A Guided concept done well in a solo moves to Unguided.
- **Refreshers:** one is due in the next feature whenever the number of `done` features (build and extend) is a multiple of 3. Pick the graduated concept with the oldest "last practiced" date that the feature can use. A pass keeps it graduated and updates the date.
- **Focus:** a concept marked focus (from a solo or a recurring mistake) gets priority in features and solo tasks until its next independent approval.

## The status of a feature

The Features row's Status starts with **one phase**, then what is known so far, separated by ` · `. Modes find the
feature by its phase, so always write it.

| Phase | Set by | When |
| --- | --- | --- |
| `in progress` | the scaffold | the code exists |
| `pieces approved` | `review` | every piece is approved, skipped, or auto with its own-it check answered |
| `testing` | `/feature-test map` | the map is agreed |
| `tests closed` | the last test level, or a skip | no test level is `open`, or the tests are skipped |
| `final-reviewed (<score>/10)` | `final-review` | it ran |
| `done` | `git-review`, or when the last condition below is met | all four conditions below are true |

Example: `testing · go-me (2 of 4 pieces), own-it 3/3 · unit approved (8.3/10, 3 mine) · integration open · e2e not
needed (step of log in)`.

- **The current feature** of a mode is the newest row in the phase it needs: `review` → `in progress`; `feature-test` →
  `pieces approved` or `testing`; `final-review` → `tests closed`. None → say which phase the newest open feature is in,
  and the command that comes next. Two → ask.
- **Phases only move forward,** except that a reopened test level brings `tests closed` back to `testing`.
- A `done` feature that gets tests later keeps `done`, and its levels are added after it. `/feature-test` accepts it when
  the user names it.
- Rows from before 2026-12-01 may use other words. Read them by meaning, and don't rewrite them.

## When a feature is `done`

The only definition; the other files point here. A build or extend feature is `done` when **all** of these are true:

1. Every piece is approved in `review`, recorded as skipped, or auto with its own-it check answered.
2. Each test level (unit, integration, E2E) is `approved`, `auto`, `not needed` or `skipped` in `feature-test`, or the
   row says `tests skipped`.
3. `final-review` ran, the user typed its fixes, and the type check, the tests, lint and `npm run lint:api` pass.
4. Its PR is merged.

`final-review` can't be skipped. A PR merged before it leaves the feature open, and the next step is `final-review`.
Features marked `done` or `complete` before 2026-12-01 keep their status.

## Other tracks

- **Design stage:** `questions` → `draft` after 2 design rounds rated **Strong**. Design never graduates.
- **Tests:** trained by the `feature-test` skill, in every feature, after its pieces are approved.
  - Test concepts follow the same stages as core concepts. An approved test is one approval of its concept; several
    approved tests of the same concept in one feature still count as one.
  - One level at a time: unit, then integration, then E2E. The states of a level are in `feature-test/SKILL.md`.
  - Record `user tests written: <n>` in Tracks, and the levels in the Features row's status:
    `unit approved (8.3/10, 3 mine) · integration not needed (no database) · e2e skipped (<reason>)`.
  - **Refreshers:** a graduated test concept comes back in `/feature-test`, not in `feature-build`: when its level is open
    and it was last practiced 3 or more features ago, one of the user's tests there is of that concept, Unguided. One per
    level. The result counts as any refresher's.
  - A test plan rating goes in the Log. It is not a design rating, so it doesn't move the design stage. Planning the
    tests never graduates, like design.
- **Journeys:** the user journeys an E2E test should prove, in the Journeys table. `/feature-test map` keeps it: the user
  names the journey of the feature, and Claude adds or updates its row. **A journey is ready when all its steps are
  `done` or `testing`;** the feature that completes it needs the E2E level. A ready journey with no E2E test is a next
  step in progress mode, so it can't be forgotten.
- **Foundations:** each one is done when it's `written` (the user wrote it and it was approved) or `explained` (the user answered the explain-back questions well). At most one per feature, in table order.
- **Bug hunt level:** 1 → 2 after 2 hunts found and fixed independently at level 1. 2 → 3 the same way.
- **Solo reminder:** suggest a solo session when the last one was more than 14 days ago.
- **Recurring mistake:** a Must fix that appears in two or more reviews. Remove it after two approved reviews in a row where that concept was practiced without the mistake.
  - When it is recorded, its concept gets **focus**, and the next session offers a drill on that exact pattern
    (see SKILL.md, "At the start of every mode"). Record the drill in the Drills table.
- **Git reviews** (`git-review.md`): one per merged feature PR. Record the date, PR, the commits / PR / squash
  scores, the overall and the biggest miss in the Git reviews table. Git concepts have no stages (Claude never writes
  commits or PRs): count approvals (a part scored 8 or more with no Must fix) and keep the last result. A git Must
  fix seen in two git reviews is a recurring mistake.
- **Language concepts:** when a review's Must fix is a JavaScript/TypeScript mistake (not a backend one), record it
  under its Language concept and offer a drill. Language concepts move up like core concepts: a passed drill without
  hints counts as one independent approval at the concept's stage.

## Concept names

Reuse these names. Add new ones only when nothing fits.

- **Repository (Prisma):**
  - find by unique field, existence check
  - create, update, delete
  - filter + pagination
  - include relations
  - aggregate / group by
  - translate Prisma errors
- **Validation (Zod):**
  - required and format rules
  - length and range rules
  - transforms (trim, lowercase, coerce)
  - cross-field refinement
  - query/params validation
- **Service:**
  - orchestration flow
  - uniqueness check with DB constraint
  - multi-write interactive transaction
  - password hashing usage
  - work after commit
  - authorization check
- **Tests:**
  - unit: schema test, unit test with fakes, helper test
  - integration: route test with Supertest, repository test on the database, service test on the database
  - E2E: E2E journey test
- **Git:**
  - commit messages (what and why)
  - commit size and order (each one builds)
  - PR description
  - squash commit
- **Language (JavaScript/TypeScript):**
  - classes and instances (`new`, `extends`, `super`, fields)
  - control flow and early return
  - async errors (`await`, `try/catch`, rethrow)
  - narrowing `unknown`
  - method chains and call order

## Progress mode (`/feature-build progress`)

Show a short summary:

- design stage and the last design ratings
- core concepts grouped by stage, with counts and focus marks
- user tests written, the test concepts with their stages, and the last score of each test level
- foundations left
- bug hunt level
- the last solo session and its verdict
- recurring mistakes
- language concepts and the drills done
- the last git review and its scores

Then suggest **one** next step. Pick in this order:

1. A drill, if a recurring mistake has no passed drill yet.
2. A solo session, if one is due.
3. `/feature-test`, for a feature in phase `pieces approved` or `testing`.
4. `final-review`, for a feature in phase `tests closed`.
5. Finishing a feature that is `final-reviewed` but not `done` yet.
6. A git review, if the last merged feature PR has none.
7. `/feature-test e2e`, for a journey that is ready and has no E2E test.
8. A feature that practices a focus concept or a recurring mistake.
9. A bug hunt, if none in the last 3 features.
10. An extend task, if none in the last 3 features.
11. A feature with the concept closest to moving up.

## Template

```markdown
# Learning progress

## Tracks
- Design stage: questions (Strong rounds: 0)
- Tests: user tests written: 0
- Features done: 0
- Bug hunt level: 1
- Last solo: never

## Concepts
| Concept | Area | Stage | Guided ✓ | Unguided ✓ | Assisted | Focus | Last practiced |
|---|---|---|---|---|---|---|---|

## Foundations
| Foundation | Status (todo / written / explained) | Date |
|---|---|---|
| Error classes + errorHandler | todo | |
| Zod validate middleware | todo | |
| Controller + router | todo | |
| Module wiring (constructor DI) | todo | |
| Prisma model + migration | todo | |
| Mapper + response types | todo | |
| createApp + Supertest setup | todo | |

## Recurring mistakes
- (none yet)

## Features
| Feature | Type (build / extend) | Design rating | Plan | Status | Date |
|---|---|---|---|---|---|

## Journeys
| Journey | Actor | Steps (feature, done or not) | E2E test |
|---|---|---|---|

## Bug hunts
| # | Feature | Level | Category | Fixed independently? | Hints | Date |
|---|---|---|---|---|---|---|

## Drills
| Date | Concept | Why (review or recurring mistake) | Result (passed / assisted / not yet) |
|---|---|---|---|

## Solo sessions
| Date | Task | Time used | Verdict | Focus after |
|---|---|---|---|---|

## Git reviews
| Date | PR | Commits | PR | Squash | Overall | Biggest miss |
|---|---|---|---|---|---|---|
```
