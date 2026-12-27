# Review mode

One clean pass from green code → **Done**. No 6-gate maze (`final-review`, `explain-back`, `SQL check`, `own-it`, or mandatory `/feature-test` blocking).

## Quick piece review: `/feature-build review <piece>`

For fast feedback right after finishing one piece:

1. Run `npm run lint`, `npm run typecheck`, and the tests covering that piece.
2. Read the piece for correctness, edge cases, async/transaction safety, query efficiency, and clean naming.
3. Reply in chat (short):
   - Test result + what you did well (1–2 specific things).
   - **Must fix** (bugs, broken invariants, security/data-loss risks) and **Trade-offs / Better options** (what else you could have done and why).
   - Give hints first on Must-fix bugs; if the user asks, talk it through directly in teammate mode.
4. Keep going — no extra Obsidian note needed for a single piece review.

---

## Full feature review: `/feature-build review`

1. **Find the feature** from the argument or the newest `in progress` row in `.learning/progress.md`. Check for leftover `LEARN-TODO` markers.
2. **Run all checks:**
   - `npm run lint`
   - `npm run typecheck`
   - `npm run build`
   - `npm run lint:api` (if spec changed)
   - `npm test`
   - `npm run test:db -- <feature test files>` (if `db-test` is up; otherwise tell the user honestly it didn't run)
3. **Read the user's code carefully** (and verify AI-owned code matches it):
   - **Correctness & contract:** flow, status codes, error codes, and `docs/api/` all agree.
   - **Cross-module & invariants:** stored totals updated, other modules called through `index.ts` (never another module's repository), empty reads handled cleanly.
   - **Async & transactions:** no missing `await`, no swallowed errors, every write inside a transaction uses `tx`, nothing external inside `tx`.
   - **Queries & scale:** unique lookups where possible, no N+1 in loops, select only needed columns, DB errors translated where needed.
   - **Security:** no secrets in responses/logs, server never trusts client prices/owners/roles.
   - **Clean code:** clear names, small functions, no noisy comments.
4. **Break-check** in a temporary copy (`stack.md`, "Temporary copy"): break each key rule/error line of the feature and confirm at least one test fails on its assertion. If a test stays green when a rule is broken, flag it (or fix AI's test). Delete the copy afterwards.
5. **Security review** (when touching auth, tokens, passwords, payments, orders, money, admin actions, or personal data): launch `security-reviewer` on the feature's files, write `04- (Security) <Feature>.md` in the vault folder, fix Priority 1 findings in AI code (or flag them for the user's code), and log Priority 2/Low items to `00- Security Priorities.md`.

### If there are Must-Fix items

Reply in chat (short, direct, no score):

- **Checks:** real results of lint, typecheck, tests, and break-check.
- **What's strong:** 1–3 specific strengths.
- **Must fix:** each item with `file:line`, what breaks at runtime, and a sharp hint (or teammate discussion if they ask).
- **Trade-offs / Worth knowing:** 1–2 alternative approaches worth thinking about (optional, never blocking).
- Never edit the user's code unless they ask; fix any bug found in AI-owned code and say so.

### When everything is clean (Approved → Done!)

1. **Remove `LEARN-TODO` markers** (offer or remove cleanly if approved, keeping all user code intact).
2. **Update Obsidian notes** (`notes.md` — keep total folder ≤ 5 short pages):
   - Update `03- Decisions & Trade-Offs.md` with the final trade-offs, test results, security summary, and draft commit/PR message.
   - If the feature introduced a **genuinely new** critical engineering concept (locking, idempotency, state machine, scale/indexing), write 1 short `Explanations/` note (~60–100 lines max). Skip if already covered.
3. **Update `.learning/progress.md`** (`progress-rules.md`):
   - Mark the feature `done (PR pending) · designed + coded`.
   - Update **Active Focus** / **Mastered** honestly (graduate any focus item the user nailed here!).
4. **Optional CV Log:** if this was a rich feature with real systems work, offer in one line to update `/cv-log` after merge (never block on it).
5. **Report briefly in chat:**
   - All green check counts.
   - **2-Minute Trade-Off Walkthrough** of the AI-written parts (why X over Y on the 2–3 non-obvious choices) so the user owns 100% of the PR.
   - Note paths + draft commit message & PR summary.
   - "Ready to commit and open the PR!"
