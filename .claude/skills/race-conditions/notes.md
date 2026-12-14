# Race notes

Hunt and design write one note per feature, and fix updates it. Write it for a beginner: short sentences, simple
English, and one line to explain a new term the first time it appears.

## Where

- **The feature's vault folder:**

  ```txt
  /home/qutuz0x9/MyData/Backend-Developer/CodeBase/04- Projects/Food Delivery Clone/03- Development/Features/NN- <Feature Title>/
  ```

  Find it by the feature's name (`10- Delivery Addresses`).
- **No folder yet** (design mode for a new feature): create it as `../feature-build/notes.md` ("Where") says, with only
  this note, and say in one line that `feature-build` or `feature-ship` will continue in it.
- **Name:** `NN- (Race) <Feature>.md`, with `NN` the next free number in the folder. One note per feature: a later hunt
  updates it and never writes a second one.
- **Overview:** in the folder's `00- Overview.md`, add the note's row to the notes table, and one bullet per decision
  under "Decisions made in this feature". Change nothing else in it.
- **Format:** "Format (all feature notes)" and "Mermaid rules" in `../feature-build/notes.md`. Tags: the sibling notes'
  `topic/`, `type/bug` and `concept/concurrency`.

## Sections, in order

1. A `>[!Note]` callout: the date, the mode (hunt or design), the branch, what was read (files, contract models,
   `domain-rules.md` sections), and links to the Overview and the Logic & Flow note.
2. `# <Feature>: Race Conditions`
3. A `>[!Summary]` callout: the count per severity, the most dangerous race in one line, and what the database already
   guards.
4. `## The shared state`: the map table from step 1 of `hunt.md`.
5. `## Races`: one `### R<n> - <short name>` per race, the most severe first. Headings never contain `#`, `|`, `^`,
   `[`, `]` or `:`. Under each one:
   - one line: kind · severity · confidence · status (`open`, `fixed`, `accepted` or `later`)
   - **Two requests:** who sends them, and how (a double click, two actors, a retry)
   - **Window:** the read and the write, as `file:line` and a real excerpt of at most 8 lines (design mode: the plan's
     steps)
   - **Timeline:** a table of step | T1 | T2 | database, ending at the bad result
   - **What breaks:** the rule and its source
   - **Guarded by:** nothing, or the constraint and whether its error becomes the right status
   - **Options:** 1–3 fixes with their trade-offs, the recommended one marked
   - **Decision:** written after the discussion: the action, who writes it, the date and the reason
   - **Fix and proof** (fix mode): the fix (`file` › method, an excerpt of at most 10 lines), the race test (`file` ›
     `it`), its red and green results from the real runs, and the break check
6. `## Safe, and why`: one line per candidate that turned out safe, with the guard that stops it.
7. `## Decisions`: a table of race | action | reason | status | test, one row per race, updated in place.
8. `## Open questions`: contract gaps the races ran into (`CLAUDE.md`, "Gaps in the contract"), as questions. Leave it
   out when there are none.

Add a Mermaid `sequenceDiagram` to a race only when the timeline table isn't enough (three or more steps on each side).

## The Design Checklist

`03- Development/Features/00- Design Checklist.md` has a `## Writes and races` section, built from the user's own misses.
When the user's idea for a fix misses something that matters (it doesn't stop the race, or it makes a new one), add it
there as a **question**, with `(<Feature>, race)` as its source. When the item is already there, add the feature's name
to it instead. When the user gets an item right later, mark it `✅ <Feature>`.
