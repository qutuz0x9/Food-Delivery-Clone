# Build mode

Order: Project check → Phase 1 (Design) → wait for approval → Phase 2 (Scaffold).

## Project check

Do this silently, then summarize it in one line in the plan. This skill lives in the project, so `CLAUDE.md` and
`.claude/rules/` win over anything written here.

1. **Read `package.json`:** the versions of Express, Prisma, Zod, Vitest and Supertest, the scripts, and the module system. Check whether `tsconfig.json` exists.
2. **Find the module** named in the request and the closest existing feature. Mirror its structure, naming, error shape and transaction style.
3. **Find the issue:** the number in the request (`#9`), or an open issue assigned to the user with this title
   (`gh issue list --assignee @me --state open --json number,title`). Read it with `gh issue view <n>`. Keep its
   acceptance criteria and **every question or decision it asks for**. Show them to the user in the first interview
   message, because they are requirements, not answers. No issue, or `gh` fails → say so in one line and go on.
4. **New project or missing parts of the stack:** plan a "Project setup" step with the dependencies to install and the base files from the default layout in `stack.md`.
5. **Decide what the user gets this time,** using `.learning/progress.md`:
   - **Design stage:** `questions` or `draft`.
   - **Core concepts:** the stage of each one this feature uses.
   - **Foundation:** the next undone one. If the feature creates it, the user writes it. If it already exists, the user explains it back.
   - **Refresher:** if one is due, pick a graduated concept this feature can use, the one practiced longest ago.

## Phase 1: Design

If the feature request is too vague to design (for example, it's unclear what the feature does), ask up to 3 short questions first. Do not ask design questions here. Design is the user's job, below.

Before the first design question, create the feature folder with its **Overview** hub, the **Database Diagram** note and the **Questions** note (see `notes.md`), so the user can see the tables while answering and has room to answer. Update the Overview after every later note.

If the vault has a **Design Checklist** (`03- Development/Features/00- Design Checklist.md`, see `notes.md`), give its path in the first interview message and suggest rereading it first. It lists the user's own past misses, so it's their learning, not a hint for this feature.

### Design stage `questions`

Interview the user one section at a time, **in `00- Questions.md`** (see `notes.md`): append the section's questions as `## Design <n> - <Section>`, and the user answers them all there, then types `answered`. Start the first message with one line: it takes about 10 minutes, short answers are fine, "I don't know" is a fine answer, `skip` leaves a question empty, and `back` means they changed an earlier section (read it again).

Go through these 7 sections in order. Adapt the questions to the feature: drop the ones that don't apply, and add one when the feature needs it (for example, "Should register also log the user in?").

1. **Endpoint:** method → route → request body → success status → response body
2. **Business logic and flow:** no numbered questions here; the user prefers this. It works in three steps:
   1. **The user tells the flow in their own words,** from "the client sends the request" to "the client gets the
      response", in one go, under one `**My answer:**`. Ask for it in one line, and name what a full flow usually
      covers so they can include it:
      who is affected, the rules and where they come from, what is read, checked, decided and written, what happens
      on each side of a check, which rows change state, and anything after the response. Point to
      `.claude/rules/domain-rules.md` (or the project's rules file) and the contract as places to look.
   2. **Claude checks the flow and gives hints, not answers and not questions.** Write each hint as a short
      statement that points at **where** to look or **what kind** of thing is missing, never at the fix. For example:
      "The Accounts section of `domain-rules.md` has a rule about presenting a token; compare your flow with it."
      or "Your flow has checks but doesn't say what happens when one fails." or "One column you set is read by
      another feature." At most 5 hints, the most important first, as a `> [!tip] Hints` callout under the flow. No
      verdicts here; they come after all 7 sections.
   3. **The user may revise the flow once** under `**My revision:**` (or say `done`). The revised flow is the one
      compared and scored.

   At the comparison, this section gets one judged item per step or rule of the final flow, plus one per item the user
   missed.
3. **Errors:** the user never lists errors here. Claude gives the shared ones, and the user answers 2-3 error puzzles
   about this feature (see "The Errors section" below)
4. **Data:** never a list of tables and columns. 2-3 puzzles on real-looking rows (see "The Data section" below)
5. **Validation:** rules for each field → which rules go in the Zod schema and which in the service
6. **Transaction:** is one needed? → what goes inside → what runs after it
7. **Edge cases and security:** every case the user can think of, one per line. Give
   four thinking prompts, with no answers, because beginners often have nothing to start from here:
   - *two requests at the same moment?*
   - *a step fails halfway?*
   - *what would an attacker try?*
   - *data that already exists, or was deleted?*

Each section:

- **In the file:** one `###` per question, in the order above, each with `**My answer:**` (see `notes.md`). Under the
  `##`, it may point to where to look (for example, "read `src/prisma/contract.prisma`"), but never hints at the
  answer.
- **In chat, one or two lines only:** `Phase 1: Your Design · <Section> (<n>/7) is in 00- Questions.md. Answer under
  each question, then type answered.` The first message also gives the paths of the Questions note, the Database
  Diagram and the Design Checklist.
- **If the answer can be copied from a file, it isn't a question.** Give that part, and ask something the user must work
  out: predict, compare, decide, find the bug. This goes for every section.
- **When the user types `answered`,** read the section from the file. Don't judge it: all feedback waits for the
  comparison. If an answer is empty, unclear or missing, add a `> [!question]` under only those answers and say in chat
  which numbers to look at. `skip` and "I don't know" are answers.

**The Errors section** trains judgement, not copying (the user's request, 2026-12-14: listing the same errors in every
feature taught nothing). It has two parts:

1. **Given:** a read-only table of the errors this route gets for free from shared code (`authenticate`, `requireRole`,
   `validate`, `errorHandler`), read from the real files. Don't put an error of the feature itself in it, and don't
   name what is missing: that would give away an answer.
2. **2-3 puzzles,** each a `###` about this feature's real code or flow. Pick the kinds that fit the feature and the
   user's open Design Checklist items, and don't repeat the same mix as the last feature:

   | Kind | The user answers |
   | --- | --- |
   | **Decide** | a case with two or more defensible statuses: which one, and what the client app does with it. An error decision the issue leaves open is always one of these |
   | **Which error wins** | one request with several problems at once: what comes back first, and after each fix |
   | **Trace it** | a case and a real method: which line throws, what the client gets, and if that is the right answer |
   | **What does it leak** | two possible answers: what an attacker learns from each |
   | **Fix the response** | a bad error response: what is wrong with it for the client |

   A puzzle never says "you forgot this case". A missing outcome in the user's flow is judged in Business logic and flow.
   A kind answered right in two features in a row gets a harder version, or is dropped.

**The Data section** works on rows, not on names (the user's request, 2026-12-14: naming tables and fields that are
already in the diagram taught nothing). It has two parts:

1. **Given:** 2-6 small rows per table, before the request, with the important columns only. Include rows that a careless
   write would damage (another user's row, an old or closed one), but never point at them.
2. **2-3 puzzles,** each a `###`. Pick the kinds that fit the feature and the user's open SQL and checklist items:

   | Kind | The user answers |
   | --- | --- |
   | **Before and after** | the cells that change, and a row they leave alone on purpose. Use it whenever the feature writes |
   | **Write the SQL** | the statements that do it, how many rows each changes, and what a missing condition breaks |
   | **Explain the value** | why a stored value looks the way it does, and what that means for the code |
   | **Find the bad row** | rows left by a buggy version: what the bug was, and who notices it |
   | **Will the database stop it** | a few bad writes: which ones a constraint refuses, and what must stop the others |
   | **Who else reads it** | another feature that breaks when this column gets the wrong value |

   Which module owns each table, and any contract change, are Claude's to put in the plan (section 5), unless the feature
   makes them a real decision. Then they are a puzzle.

In Edge cases, the user lists cases instead of answering numbered questions. After their list, ask once in
chat "More cases, or `done`?"; new cases go under the same answer. Business logic and flow follows its own three steps
(above).

**Test design, after Edge cases:** when the user says `done` in Edge cases, launch the `test-designer` agent with
phase `design`, the feature and its module, the user's answers to all 7 sections, the vault feature folder and the file
name `02- Test Design.md`. It writes that note (see `notes.md`) and returns `COVERED`, `HINTS` and a `FULL LIST`. Then:

1. Add the note's row to the Overview. Put the `HINTS` exactly as the agent wrote them under the Edge cases answer in
   `00- Questions.md`, as a `> [!tip] Hints` callout, with no answers added. In chat: the Test Design note's path, how
   many of the user's cases it covers, and "the hints are under your Edge cases answer".
2. The user may add cases once under `**My revision:**`, or say `done`. The revised list is the one compared and
   scored. Add the new cases to the note's "My cases, by technique" table.
3. Keep the `FULL LIST` out of the chat and the notes until the comparison. Use it there, for the Edge cases
   **Missed** items, and in plan section 8. `/feature-test` starts from that section, so every agreed case must be in
   it.

If the agent fails, say so in one line and go on without it.

When a section is finished, append the next one to the file and say so in one line. Don't repeat the answers in
chat: the user can see them in the file.

When all 7 sections are done, **compare** (the You vs me step). Judge every answer, and every item the user missed,
with one of these verdicts:

- **Match**
- **Missed:** something important is missing
- **Different, valid:** use the user's design
- **Different, risky:** explain the trade-off and let the user choose
- **Wrong:** a bug or security problem; it must change

Then rate the round:

| Rating | Meaning |
| --- | --- |
| **Strong** | no must-fix gaps |
| **OK** | 1–2 must-fix gaps |
| **Needs work** | 3 or more |

A **must-fix gap** is any of these:

- a missed error case that changes the API contract
- wrong status code meaning
- a missing constraint that allows bad data
- a missing or wrong transaction that can leave data inconsistent
- a security problem
- a missed business rule, or a flow step in the wrong order, that lets bad data in or lets an action happen that the
  rules forbid

Then, in this order (see `notes.md` for each note):

1. **Verdicts in `00- Questions.md`:** a `success`, `warning` or `failure` callout under every answer, a `### <item>
   (missed)` for every item the user missed, and a `Why` link on every non-success.
2. **The Design Review note:** the score, the rating, and one explained section per non-success item. It never quotes
   the user's answers.
3. **The plan** from the agreed design, then the **Logic & Flow** note, and the **Test Design** note's "All cases
   (after the design)" section from the agent's full list and plan section 8.
4. **`## Think before you code`** in `00- Questions.md`: plan section 11, one `###` per question. Answering is
   optional; the next review judges what is answered.
5. **The Design Checklist:** add every **Missed**, **Wrong** and must-fix item (create it on the first round).

**In chat, short:** the score and the rating, the must-fix gaps one line each, the 2–3 biggest strengths, the paths of
the Questions note (verdicts) and the Design Review (explanations), then the short plan (below). No full table in chat:
the verdicts are under the answers.

### Design stage `draft`

1. Create `.learning/plans/<feature-slug>.md` with the plan template headings and a one-line hint under each. The user fills in sections 1–3 and 5–8.
2. Tell the user to fill it in and say `ready`. Stop.
3. **Design review:** for each section, list what's good and the issues as **Must fix / Should fix**. Write the issues as questions, not answers. Rate the round (same scale as above).
   For section 8, first launch the `test-designer` agent with phase `design`, the plan path, the vault feature
   folder and the file name `02- Test Design.md`. It writes the Test Design note. Its hints are the section 8 issues, and its full list stays hidden, as
   in the `questions` stage.
4. The user revises until there are no Must-fix issues. Then Claude writes sections 4, 9, 10 and 11, finalizes the
   plan, and fills the Test Design note's "All cases (after the design)" section.
5. Write the **Design Review** note (see `notes.md`): the score per plan section and one explained section per
   issue. The plan itself holds the user's answers, so in this stage the Questions note starts with `## Think before
   you code`. Then the **Logic & Flow** note from the finalized plan. Add the round's Must-fix issues to the **Design
   Checklist**.

### Plan template

Write the plan to `.learning/plans/<feature-slug>.md`. In chat, show a short version: the decisions the issue asked
for, the approval tests in one line, the user's part (section 10) as a table, and the plan's path.

```markdown
# Plan: <Feature>

Notes: <vault feature folder, see notes.md>
Issue: <#n and title, or none>
Branch: <the current branch; on `main`: not created yet>
Go: <go-me, go-me (pieces) or go-auto; added after the choice>

## 1. Goal and assumptions
What the feature does, and the assumptions.
From the issue: the acceptance criteria, and each decision it asks for with what we decided.
Project: <TS or JS, Express version, existing feature mirrored>. New dependencies: <list or none>.

## 2. Endpoint contract
- Method and route
- Request body: example JSON
- Success: status code and example JSON
- Errors table: Case | Status | Error code / message

## 3. Business logic and request flow
- **Rules:** every business rule the feature follows, one per line, with its source (contract, rules file, decision).
- **Flow:** numbered list, one line per hop, saying what happens and why that layer owns it:
  router → validate middleware → controller → service → repository → Prisma → back up → errorHandler.
  Inside the service, one line per check, decision and write, in the order they run.
- **Decisions:** each branch point with its condition and both outcomes.
- **State changes:** each row that changes state (from → to), and what must never happen.
Show where each error is thrown and where it becomes a response.

## 4. Files
Table: File | Layer | Who writes (Claude / You) | Purpose

## 5. Data model
Tables and fields the feature reads and writes, with the constraints that matter. **Contract change:** none, or the
proposed change (fields, types, constraints, indexes, migration name). The contract is the source of truth: something it
doesn't model is proposed and agreed here, never added later.

## 6. Validation rules
Table: Field | Rules | Where (Zod schema vs service)

## 7. Transaction and error design
- Which writes run inside one interactive transaction, and what runs after it.
- What happens on failure.
- Which layer translates Prisma errors (e.g. a unique violation) into app errors.

## 8. Edge cases and security

## 9. Approval tests
Table: Test (describe › it) | What it checks | Covers | Kind (success / key failure)
Claude writes them. The other cases of sections 2 and 8 are left for `/feature-test map`.

## 10. Your part
Table, in the recommended order (usually repository → Zod rules → service):
Piece | Kind (core / foundation / refresher) | Stage | One line on what it must do
Then the foundation of this feature: written, or explain-back (its 3 questions go in `00- Questions.md` at the
scaffold, answered before review).
Design rating for this round, and the user's design stage.

## 11. Think before you code
2–4 questions without answers, about things the user's design did not cover.
```

Give the paths of the Questions, Design Review and Logic & Flow notes in one line each.

End with the choice from `go.md`: **Reply `go-me` to write your pieces, `go-me <pieces>` to write only some of them,
`go-auto` to let me write everything, or tell me what to change.**

**Stop here.** Do not create code files or install anything until the user approves.

## Phase 2: Scaffold (after `go-me` or `go-auto`)

The steps below are for `go-me`. For every piece the user didn't keep, follow "What Claude does for an auto piece or
test" in `go.md`: no `LEARN-TODO`, nothing expected to fail, and your own review before the report.

**First, the branch.** Only the user and `team-lead` create branches. Before writing or installing anything, check that
the work isn't on `main`:

- Run `git status` and `git branch --show-current`. If there are uncommitted changes that don't belong to this
  feature, stop and ask what to do with them.
- **On `main`:** stop. Give the user the two ways, then wait until `git branch --show-current` shows another branch:
  `/team-lead start <issue>`, or `git switch -c feature/<feature-slug>` (extend mode: `enhance/<change-slug>`). If the
  feature's branch already exists (a feature resumed later), give `git switch <branch>` instead.
- **On another branch:** use it, whatever its name. If it clearly belongs to other work, ask first.
- Put the branch name in the plan's `Branch:` line and in the Build Log, and say it in one line. Never commit, push or
  merge without asking.

1. **Project setup** (if planned): install the dependencies and create the base files.
2. **Contract** (only when plan section 5 has a contract change the user agreed to). Prisma 8, so follow the `prisma-8`
   skill, never `prisma migrate dev` or `prisma generate`:
   - Edit `src/prisma/contract.prisma`, then `npm run contract:emit`.
   - `npm run migration:plan -- <name>`. Show the planned migration and **ask before applying it**.
   - `npm run db:migrate`, and `npm run test:db:migrate` when `db-test` is up.
   - Exception: if the data model is this feature's **written** foundation, leave the contract to the user, and emit and
     plan only after they write it.
3. **Claude-owned files:** write them completely, following `stack.md`.
   - **The API spec, in the same change:** when the route, a response or an error code is missing or different in
     `docs/api/`, update it (`.claude/rules/open-api-rules.md`; `/openapi-generator` for a missing domain), update
     `docs/requirements/APIs-Endpoints.md`, and run `npm run lint:api`. The agreed plan section 2 is what it must say.
4. **User-owned pieces:** create them in the `LEARN-TODO` format for their kind and stage (see `stack.md`):
   - core concepts
   - the refresher
   - a **written** foundation (guided)
5. **Tests:** write the approval tests from plan section 9, following `levels.md`, `unit.md` and `integration.md` in
   `../feature-test/`, and no others.
6. **Verify:** run the type check, lint, `npm run lint:api` (when the spec changed) and the tests (see `stack.md`).
   - Tests that cover user pieces should fail.
   - Tests of Claude-only code should pass.
7. **Progress:** update `.learning/progress.md`. Add the feature as `in progress` with its `go` choice, and record the
   design rating. Follow `progress-rules.md`, and keep the file's own layout.
8. **Notes:** write the **Build Log** and the **To-Do** notes (see `notes.md`), from the real files and the real
   results of step 6. Update the **Logic & Flow** note's "Where each rule lives" section with the real file and
   method names. Append the questions the user will answer to `00- Questions.md`: `## Explain-back - <foundation>`
   (an explain-back foundation) and `## Own it` (auto pieces, `go.md`).
9. **Report briefly:**
   - the paths of the Logic & Flow, Build Log and To-Do notes
   - files, grouped as "I wrote" and "You write"
   - the user's pieces in order, with file, method, kind and stage, and which one to start with
     (the full checklist is in the To-Do note)
   - if there is an **explain-back** foundation: the file to read, and "its 3 questions are in `00- Questions.md`"
   - the commands to run the tests and the type check
   - "When you finish, run `/feature-build review`. After it's approved, `/feature-test map`."
   - with auto pieces: the files to read, in order, and "the 3 own-it questions are in `00- Questions.md`: answer
     them there, then run `/feature-build review`"
   - if the last solo session was more than 14 days ago, one line suggesting `/feature-build solo`
