# Practice & Extend modes

## Extend: `/feature-build extend <change>`

Trains reading existing code and thinking about ripple effects before changing it. Uses the exact same lean loop as `build.md`.

1. **Read & Triage (silently):** find the existing feature, its tests, contract models, and every other module that calls or depends on it. Classify as **Routine tweak** (fast track) or **Rich change** (schema/data migration, breaking API change, cross-module side effects, concurrency, money, or security).
2. **5-Minute Impact Pass (in chat, no score):**
   - Give the user the context (which feature/files exist and the 1–3 hard risks of the change).
   - Ask the user in their own words: what breaks for **existing rows** (migration safety), **existing clients** (API compatibility), **other modules**, and **which edge cases/tests** must be added or updated.
   - Give an honest, kind **You vs Me** + write `02- You vs Me.md` (short).
3. **1-Screen Plan + Choice (`code` / `code <pick>` / `auto`):**
   - With `code`: AI updates boilerplate, spec, and tests that should fail until the change is done, and puts a clean `// LEARN-TODO: <change>` marker at the exact spot to edit (no `throw`, so existing behavior stays intact).
   - With `auto`: AI makes the full change, runs all checks + break-check, and gives the **2-Minute Trade-Off Walkthrough**.
4. **Review → Done:** `/feature-build review` checks the new behavior, verifies old behavior still works, and checks migration safety.

---

## Bug hunt: `/feature-build bug-hunt` · `bug-hunt check`

A fast **15–20 minute** real debugging sharpener — optional, never nagged.

### Setup: `/feature-build bug-hunt`

1. **Preconditions:** clean git working tree and at least one merged/working feature with tests.
2. **Pick 1 realistic backend bug** in an existing feature — prefer subtle, real-world bugs (missing `tx` on one write, inverted/missing guard, untranslated unique violation becoming 500, N+1 or missing filter, leaked field, stale subtotal, race window) over trivial typos.
3. **Plant the bug:**
   - Ask the user to run `git switch -c learn/bug-hunt-<n>` and wait until `git branch --show-current` shows it.
   - Make one small realistic bug edit and commit it as `bug-hunt <n> setup`. Never touch tests or add hint comments.
4. **Give a short real bug ticket in chat** (5–8 lines): symptom, steps to reproduce, expected vs actual. Never reveal the cause.
5. **Your job:** reproduce it, find the root cause, fix it, add 1 regression test that fails without the fix, then run `/feature-build bug-hunt check`. (Quick hints available if stuck; no penalty.)

### Check: `/feature-build bug-hunt check`

1. Compare `git show HEAD` (planted bug) vs `git diff` (user's fix) and run the tests.
2. Verify the regression test fails when the source fix is temporarily stashed (`git stash push -- <source files>` → run test → `git stash pop`), only if changes are cleanly split between fix and test.
3. Ask in one line: *"What was the root cause in 1–2 sentences?"* (skip if already explained).
4. Give crisp feedback (root cause vs symptom fix, test quality, alternative fix if relevant), log a 1-line win in `.learning/progress.md` (`Sharpener Log`), and ask before switching back and deleting `learn/bug-hunt-<n>`.

---

## Solo: `/feature-build solo` · `solo done`

A fast **30–45 minute** cold mini-challenge (no AI code help) to prove you can still think and code on your own — optional, never nagged.

### Start: `/feature-build solo`

1. **Pick a small, focused backend problem** sized for **30–45 minutes** (not a 2-hour whole-app build): e.g., one tricky service method + transaction + 2 tests, or one small Express endpoint with a race/money/state rule in a fresh domain (bookings, wallet transfer, coupon redeem, seat reservation).
2. **Set up the folder** the user chooses (outside `src/`, e.g. a scratch folder or `SOLO-TASK.md`) with clear requirements, acceptance criteria, and a 35-minute target.
3. **Rules:** docs and search are allowed; AI gives **no code help** during the session (only clarifies requirements like an interviewer). Stopping early is totally fine.

### Finish: `/feature-build solo done`

1. Run their tests and typecheck, and check each acceptance criterion.
2. Give **honest, practical feedback** (no `/10` score):
   - What worked cleanly.
   - Top 2–3 things a senior reviewer would improve (with concrete trade-offs).
   - Add 1–2 real gaps to **Active Focus** only if they're worth practicing; otherwise celebrate what held up cold.
3. Log 1 line in `.learning/progress.md` (`Sharpener Log`). Never edit their solo code unless they ask afterwards.
