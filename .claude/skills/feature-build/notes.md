# Feature notes

Short, scannable Obsidian notes — **maximum 5 pages per rich feature or multi-endpoint issue**, **one topic per page**, and **50–90 lines max per page** so the user can actually open and read them in 1–2 minutes without losing focus.

Write for a beginner-to-mid engineer who speaks English as a second language: short sentences, simple English, and a one-line explanation of any new term.

## Strict rules

- **One topic, one short page.** Cut before adding. Never write 250-line essays.
- **No duplication:** never repeat the same flow, error table, or code snippet in two notes.
- **Never generate:** `00- Questions.md`, `04- Logic & Flow.md`, `05- Build Log.md`, `06- To-Do.md`, `NN- (Final Review)`, or `NN- (Review) Piece Reviews` in `feature-build`. Those were retired to stop note bloat.

## The max-5 pages (Rich Engineering feature)

All notes live directly in the feature's folder (no subfolders):

| # | Note | Purpose | Target length | When |
| --- | --- | --- | --- | --- |
| 1 | `01- System Map.md` | Concise DB diagram + related modules & invariants | ~50–70 lines | Before Step 1 thinking pass |
| 2 | `02- You vs Me.md` | Only your real design/edge-case gaps + what you got right (kind, no score) | ~50–80 lines | After Step 2 You vs Me |
| 3 | `03- Decisions & Trade-Offs.md` | 1-page plan + **Why X over Y** (other options considered) + test results + draft commit/PR | ~70–90 lines | Scaffold/auto, finalized at review |
| 4 | `04- (Security) <Feature>.md` | Real security findings (Priority 1 fixed, Priority 2 logged) — **only when sensitive** | ~50–80 lines | Review / auto (if sensitive) |
| 5 | `Explanations/NN- <Topic>.md` | **Only** when a genuinely new critical concept appears (locks, money, state, scale) — 1 short note | ~60–90 lines | After build/review (if new) |

### Routine CRUD

Write **at most 1 tiny page** (`01- <Feature> Summary.md`, ~30–40 lines): endpoint, files changed, real test count, any trade-off (if any), and draft commit message.

## Where

- **Vault:** `/home/qutuz0x9/MyData/Backend-Developer/CodeBase`
- **Feature folder:** `04- Projects/<project>/03- Development/Features/NN- <Feature Title>/`
  - Match the code folder loosely (`Food-Delivery-Clone` → `Food Delivery Clone`).
  - `NN` continues the existing numbering (`01`, `02`, ...).
  - Extend mode: `NN- (Extend) <Change Title>`.
- **Explanations folder:** `04- Projects/<project>/03- Development/Explanations/NN- <Topic>.md`.
- **Never** write into the project's `Tasks/` folder.

## Format (all feature notes)

- **Frontmatter:** copy the shape of sibling notes:
  - `tags`: 1–2 `topic/` (e.g. `topic/express`, `topic/typescript`), one `type/` (`type/reference`, `type/comparison`, or `type/concept`), and 0–2 `concept/` if relevant.
  - `related-to: "[[00- Food Delivery Clone - Overview]]"` (or the project's Overview note), then a `---` line.
- **Point of view:** the notes belong to the user ("my design", "what I missed", "why we chose X").
- **Links:** use `[[<full vault path without .md>|<short name>]]`, only to notes that exist.
- **Real numbers only:** test counts and results come from real command output, never from plans.
- **Short code excerpts:** copy from real files, max 8–10 lines.
- **Inline code never starts with `=`:** Dataview treats it as a query. Write `a === b`, not `=`.
- **Markdown:** one `#` title, language on every code fence, blank lines around headings/lists/fences.

## Page shapes

### 01- System Map.md (`type/reference`)

1. `# <Feature>: System Map` + one-line `>[!Note]` (date, endpoint, issue).
2. `## Tables & Relations`: **one** small Mermaid `erDiagram` with keys (`PK`, `FK`, `UK`) and behavior columns only (status, `deleted_at`, money, expiry). Skip `created_at`/`updated_at` and optional text.
3. `## Cross-Module Impact`: 3–5 bullets showing which other modules/tables this feature reads, calls (via `index.ts`), or affects.
4. `## Constraints That Matter`: a compact table (table | constraint | what it guards) — only the constraints that affect code.

### 02- You vs Me.md (`type/comparison`)

1. `# <Feature>: You vs Me` + one-line `>[!Summary]` (the 1–2 biggest lessons, no score).
2. `## What I Nailed`: 2–4 short bullets.
3. `## Gaps & Ripple Effects`: one short `###` per real gap (what happens in production if missed + the fix, 3–5 lines each). Skip obvious plumbing.
4. `## Edge Cases to Remember`: short bullet list of the tricky cases and which test level proves each.

### 03- Decisions & Trade-Offs.md (`type/concept`)

1. `# <Feature>: Decisions & Trade-Offs` + `>[!Summary]` (1–2 lines: what works, mode `designed + coded` or `designed + auto`, real test counts).
2. `## The Flow`: 5–10 numbered lines (or one tiny Mermaid `flowchart TD` if branching is complex).
3. `## Why X Over Y`: 2–4 short bullets/blocks — each naming the `file › method`, **what we chose**, **what other option existed**, and **why this one won**.
4. `## Files Changed`: compact `txt` tree (mark user-written pieces with `← Me`).
5. `## Tests & Edge Cases Proved`: short table (case | level | file › test) + real check output.
6. `## Commit & PR Draft`: Conventional Commit message + 3-line PR summary (`Closes #N`).

### `04- (Security) <Feature>.md` (`type/reference`)

Written by the `security-reviewer` agent when sensitive. Keep it concise: Priority 1 fixed, Priority 2/Low logged to `00- Security Priorities.md` with `P-NN` ids.

### `Explanations/NN- <Topic>.md` (`type/concept`)

Only when the feature uses a **genuinely new** critical concept (row lock, idempotency, state machine, cents math, indexing). Max ~60–90 lines:

1. `>[!abstract] TL;DR` (2 sentences: problem + fix).
2. `## The Failure`: concrete bad timeline (short `txt` or Mermaid `sequenceDiagram`).
3. `## The Fix & Trade-Offs`: real 5–10 line excerpt + why this approach over alternatives + what it does *not* prevent.
4. `## When to Use It`: 3-row table of where it fits in this project.

## Mermaid rules

Obsidian renders Mermaid, but a syntax error renders blank:

- Quote any label with spaces, symbols, or parentheses: `A["revoked_at set?"]`, `B{"expired?"}`.
- No `"` inside a label (use `'`), no raw `<`, `>` or `|` inside a label.
- Keep labels short (a few words) and node ids unique within a diagram.
- Label edges with `-->|yes|` / `-->|no|`.

## Compatibility (for feature-ship and feature-test)

`feature-ship` and `feature-test` still reference `00- Overview.md` and `00- Design Checklist.md`. When `feature-build` runs on a folder that already has `00- Overview.md`, update its status/notes table briefly; otherwise `feature-build` does not need to create `00- Overview.md` or append to `00- Design Checklist.md`.
