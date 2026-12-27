# Progress rules

Progress lives in `.learning/progress.md`. Its job is to be **honest, useful, and motivating** — never a guilt sheet.

## Core principles

- **No `/10` scores**, no `Needs work` stamps, no `Skipped in a row` counters, no `user tests written: 0`, and no "overdue" nagging.
- **Both `designed + coded` and `designed + auto` are real progress.** You designed the feature and chose the right tool for your time.
- **Small Active Focus (max 5 items):** never let a checklist grow to 60 items. Track only the **3–5 highest-leverage engineering habits** currently being sharpened.
- **Fast, real graduation:** the moment the user nails an Active Focus item on a real feature without help, move it straight to **Mastered** (with the feature name and date) so real growth is visible.

## File layout (`.learning/progress.md`)

```markdown
# Engineering Progress

## Active Focus (max 5)

The 3–5 thinking or coding habits I am sharpening right now. As soon as I nail one on a real feature, it moves to Mastered.

- **<Short habit name>:** <one clear line on what to watch for> *(from: <feature>)*

## Mastered

Habits I used to miss and now catch naturally.

- ✅ **<Short habit name>** — nailed in <feature> (<date>)

## Features Owned

| Date | Feature | Track | How I Built It | Key Engineering Topics | Status |
| --- | --- | --- | --- | --- | --- |
| 2026-12-27 | Add cart item (#72) | Rich | designed + auto | row lock, atomic replace, cents math, server pricing | PR #120 |

## Sharpener Log (Bug Hunts & Solos)

Optional 15–45 min sessions, never required or overdue.

| Date | Kind | Topic | Takeaway |
| --- | --- | --- | --- |
```

## Updating progress

- **After Step 2 (`You vs Me`):**
  - If the user caught an **Active Focus** item cleanly → move it to **Mastered** right away and celebrate it in one line.
  - If a major new blind spot surfaced (security, data loss, cross-module invariant, concurrency) and Active Focus has fewer than 5 items → add it concisely. If already at 5, replace the least important one or merge similar items. Never exceed 5.
- **After Step 3 (`code`):** add a row in **Features Owned** with Status `in progress` and How I Built It `designed + coding`.
- **After Step 3 (`auto`) or Routine CRUD:** add a row with Status `done (PR pending)` and How I Built It `designed + auto` or `routine CRUD`.
- **After `/feature-build review` (approved):** change Status to `done (PR pending)` and How I Built It to `designed + coded`.
- **After `bug-hunt check` or `solo done`:** append one clean row to **Sharpener Log**.

## Progress mode (`/feature-build progress`)

Keep the reply short and energizing (10–15 lines):

1. **Momentum:** features built recently (Rich vs Routine, how many coded vs auto).
2. **Mastered recently:** highlight the latest habits that clicked.
3. **Active Focus (max 5):** list the current 3–5 items concisely.
4. **One optional suggestion** (never framed as overdue): e.g., the next rich issue from the roadmap, or an optional 15-min bug hunt if they're in the mood.

## Compatibility with `feature-ship` and `feature-test`

- `feature-ship` appends a row to the Features table (`ship`). Keep `## Features Owned` compatible with existing rows (do not delete historical entries).
- `feature-test` is optional and never blocks a `feature-build` feature from becoming `done`.
