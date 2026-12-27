# Build mode

Order: Read & Triage → Thinking Pass (in chat) → 1-Screen Plan & Choice → Build / Scaffold.

This skill lives in the project, so `CLAUDE.md` and `.claude/rules/` always win over anything written here.

## Step 0: Read & Triage (silently)

Read before saying anything:

1. **The issue:** accept `issue 72`, `#72`, `72`, or a feature name (look up a matching open issue with `gh issue list --assignee @me --state open --json number,title`, then `gh issue view <n>`). Keep every endpoint in the issue, its acceptance criteria, and any open decisions. If `gh` fails or there is no issue, note it in one line and continue.
2. **The contract:** `src/prisma/contract.prisma` for every table this feature reads, writes, or depends on (columns, `VarChar` limits, unique/CHECK constraints, enums, FKs, `deleted_at`).
3. **The rules & spec:** relevant sections of `.claude/rules/domain-rules.md`, `docs/api/paths/<domain>.yaml`, and `docs/requirements/APIs-Endpoints.md`.
4. **Neighboring modules:** the closest existing feature and every other module this feature calls or affects.
5. **Repo state:** `git status`, `git branch --show-current`, and `.learning/progress.md` (**Active Focus** items).

### Classify every endpoint (per-endpoint triage)

An issue often contains **2–5 endpoints** mixing routine reads/writes with 1–2 hard endpoints. Classify **each endpoint individually** as **Routine CRUD** or **Rich Engineering**:

- **Rich Engineering** if the endpoint involves **any** of:
  - Orders, payments, money, totals, refunds, discounts, payouts
  - Auth, tokens, sessions, permissions, sensitive security boundaries
  - Concurrency / races (check-then-act, unique inserts, double submit, shared rows)
  - Multi-table transactions or state transitions (status machines)
  - Cross-module side effects (one action changes invariants another module depends on)
  - Performance, query optimization, indexing, or high-load / scale concerns
  - A pattern the project has never used before
- **Routine CRUD** if it is standard create/read/update/delete on one domain with none of the above (e.g., `GET /cart`, `GET /orders`, `GET /orders/:id`).

Show the classification in a short table (endpoint | track | why) so the user can override any row:

- **0 Rich endpoints** → whole issue takes **Track A (Routine CRUD)**.
- **1–2 Rich endpoints** (most issues) → **Track B** in **one shared pass** (all Routine endpoints in the same issue are built and tested automatically by AI in the same PR; the thinking pass and your 1–2 surgical pieces focus only on the Rich endpoints).
- **3+ Rich endpoints** (big issue) → 1 shared `01- System Map.md` for the whole issue, then offer to **chunk it on the same branch** (Rich endpoint 1 → green → Rich endpoint 2 → green → 1 combined review and PR) so no single sitting gets heavy. Always **1 issue = 1 branch = 1 PR = 1 vault folder (max 5 short pages)**.

---

## Track A: Routine CRUD (Fast Track)

Do not waste the user's energy on plain CRUD.

1. Show a **1-screen plan** in chat (endpoint, rules, files, tests, and any open question from the issue or contract gaps).
2. Ask: **Reply `go` to ship it, `rich` to do the full learning pass instead, or tell me what to change.**
3. After `go`: check the branch (Hard stops), write the code, OpenAPI spec, and tests, run self-review + break-check + lint + typecheck + build + tests (and security review if touching personal/admin data).
4. Write **1 tiny summary note** in the vault (see `notes.md`, "Routine CRUD"), update `.learning/progress.md` (`routine CRUD`), and report in chat: what works, real test counts, any non-obvious trade-off (if any), and the draft commit message.

---

## Track B: Rich Engineering (Fast Systems Thinking + Flexible Coding)

### Step 1: Set the stage (zero gotchas)

Create `01- System Map.md` in the feature's vault folder now (short DB diagram + related modules, see `notes.md`) so the user can glance at the tables if they want.

Then send **one tight chat message** (about 15–20 lines max) with:

1. **Context upfront** (never quiz the user on facts hidden in spec files):
   - Endpoint(s) and what the spec/issue already fixes (including any special fields like `replaceCart` or open issue decisions).
   - Tables & other modules touched.
   - Link to `01- System Map.md`.
2. **The 2–4 Hard Problems** in this feature (concrete names, no solutions): e.g., *"two adds at once"*, *"replacing a cart atomically"*, *"server-side price + option rules"*, *"keeping stored subtotal accurate"*.
3. **One Active Focus reminder** (only if one of the user's Active Focus items directly applies here — one line, helpful, never nagging).
4. **Your turn (5–10 min, in chat):**
   Ask the user to reply in their own words (skip obvious Zod/400/auth plumbing):
   - **Flow & System Impact:** high-level steps + how this feature affects other modules, tables, or stored totals.
   - **Hard Problems:** how you'd handle those 2–4 problems (and any open decision from the issue).
   - **Edge Cases & Test Plan:** what can break, and what kind of test proves each tricky case (`unit`, `route`, `DB / race`, or `E2E`).

Stop and wait for their reply.

### Step 2: Honest, Kind "You vs Me" + 1-Screen Plan

Read the user's reply like a staff engineer pairing with them. Do **not** penalize them for skipping obvious plumbing (like "Zod checks the body → 400"). Focus on **real engineering thinking**: logic order, cross-module impact, hard problems, security/money invariants, and edge cases.

In **one chat reply**:

1. **You vs Me** (no `/10` score, no `Needs work`, no red-pen wall):
   - **Nailed:** 2–4 real things they got right (especially systems thinking or good instincts).
   - **Gaps & Ripple Effects:** only the real things they missed or got wrong — each in 2–3 lines: what happens in production if missed, and how to handle it.
   - **Edge Cases & Test Levels:** what they caught + any critical edge case they missed (with which level proves it: unit, DB, race, or E2E).
   - **Different & Valid:** if their design differs from yours and works well, say so and use theirs.
2. **Write `02- You vs Me.md`** in the feature's vault folder (short, scannable, see `notes.md`).
3. **Show the 1-Screen Plan** in chat:
   - Agreed flow & key decisions (including any open issue decision or contract change).
   - **Files** (new / edit).
   - **Your surgical coding pick (1–2 pieces total for the pass, ~20–50 lines total — even on multi-endpoint issues):**
     - **Piece 1 (Core Brain):** the single trickiest logic, transaction, invariant, or query in the Rich endpoint(s) — never boilerplate or Routine endpoints.
     - **Piece 2 (Edge-Case Tests, optional or 1–2 sharp tests):** proving the edge cases the user cares about most (or pre-written failing tests targeting Piece 1 for immediate red → green).
   - **AI writes the other 80–90%:** every Routine endpoint in the issue, plus routes, controllers, mappers, routine Zod, OpenAPI spec, setup helpers, and the rest of the test suite.
4. **End with the guilt-free choice:**
   > Reply **`code`** to write the 1–2 pieces above (red → green), **`code <pick>`** to pick only what you want, **`auto`** to let me write everything + give you a 2-min trade-off walkthrough, or tell me what to change.

Stop here. Never write code or install packages before the user chooses.

---

### Step 3: Build / Scaffold

First check the branch (Hard stops). Never work on `main`.

If the plan includes an approved contract change, follow the `prisma-8` skill: edit `src/prisma/contract.prisma` → `npm run contract:emit` → `npm run migration:plan -- <name>` → show the migration and ask before running `npm run db:migrate` (and `npm run test:db:migrate` if `db-test` is up).

#### If the user chose `code` or `code <pick>`

1. **Write all AI-owned files completely:** routes, controllers, mappers, errors, routine schemas/queries, wiring, `docs/api/` spec + `docs/requirements/APIs-Endpoints.md` (`npm run lint:api`), and clean comment-free code (`stack.md`).
2. **Create the user's 1–2 pieces** with a single clean `// LEARN-TODO: <Piece name>` marker and `throw new Error("LEARN-TODO: <Piece name>")` (or `it.todo(...)` for a user-written edge-case test). No essay comments in code.
3. **Write failing tests that target the user's code pieces** (so the moment the user implements Piece 1, they watch real tests flip **red → green**). Write all tests covering AI-only code so they already pass.
4. **Verify:** run `npm run typecheck`, `npm run lint`, `npm run lint:api` (if spec changed), and `npm test` (plus `npm run test:db` if `db-test` is up). Confirm AI-only tests pass and user-piece tests fail cleanly.
5. **Update `.learning/progress.md`** (`in progress · designed + coding`) and write the initial **`03- Decisions & Trade-Offs.md`** (see `notes.md`).
6. **Report in chat (short, energized):**
   - What's ready and wired up.
   - Your 1–2 pieces: exact file, method/test name, 2–3 bullet goal (what it must guarantee + helpers/errors available), and the exact `npx vitest run ...` command to watch them flip **red → green**.
   - "Ask anytime for a quick hint or teammate mode. When it's green, run `/feature-build review`."

#### If the user chose `auto`

1. **Write the entire feature** (code, OpenAPI spec, `APIs-Endpoints.md`, and full tests — unit, route, DB, and race tests for any concurrency topic, plus E2E if it completes a journey and setup exists).
2. **Self-review & break-check** in a temporary copy (`stack.md`, "Temporary copy"): break each key rule/error line and confirm a test fails on its assertion; fix any weak test.
3. **Security review** (when touching auth, tokens, passwords, payments, orders, money, admin actions, or personal data): launch `security-reviewer`, save `04- (Security) <Feature>.md` in the vault folder, fix Priority 1 findings and spec drift, log Priority 2/Low items to `00- Security Priorities.md`.
4. **Verify:** run `npm run lint`, `npm run typecheck`, `npm run build`, `npm run lint:api` (if changed), `npm test`, and `npm run test:db -- <files>` (if `db-test` is up; otherwise state honestly what wasn't run).
5. **Write short Obsidian notes** (`notes.md`):
   - `03- Decisions & Trade-Offs.md` (plan, why X over Y, edge cases proved, draft commit/PR).
   - At most 1 short `Explanations/` note per **genuinely new** critical concept (max ~80–100 lines each; skip concepts already covered in `Explanations/` and just link them).
6. **Update `.learning/progress.md`** (`done (PR pending) · designed + auto`, update **Active Focus** / **Mastered** honestly from Step 2).
7. **Report in chat — the 2-Minute Trade-Off Walkthrough:**
   - What now works + real test results (and anything not run).
   - **Why X over Y (2–4 key decisions):** for each non-obvious design choice in the code, show the exact `file › method`, what was chosen, **what other option existed**, and **why this one won** — so the user owns the architecture in 2 minutes without chasing files.
   - Security findings (if any) + note paths + draft commit message.
