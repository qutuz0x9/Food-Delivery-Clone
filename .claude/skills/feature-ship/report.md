# Ship report

The report is the user's way to own code they didn't type. Write it for a beginner: short sentences, simple English,
and one line to explain a new term the first time it appears. Real numbers only: test counts and results come from
the commands you ran, never from the plan.

## Where

- **Vault feature folder:**

  ```txt
  /home/qutuz0x9/MyData/Backend-Developer/CodeBase/04- Projects/Food Delivery Clone/03- Development/Features/NN- <Feature Title>/
  ```

  When a folder for this feature already exists (e.g. `09- Update Customer Profile`), use it and continue its
  numbering. Otherwise `NN` continues the numbering of the folders in `Features/`.
- **Two notes:**
  - `00- Overview.md`: create it if it is missing, in the shape of `.claude/skills/feature-build/notes.md`
    ("00- Overview.md"), with
    no "My pieces" section. If it exists, update only its status (`shipped, not merged`), the notes table, the
    timeline, what's next and the decisions.
  - `NN- (Ship) <Feature> Report.md`: the report below. `01` is the plan (written at step 3), so the report is `02`
    and the security review `03`.
  - The Overview's notes table lists the plan, the report, the security review and the critical topic notes.
- **Format:** follow "Format (all feature notes)" and "Mermaid rules" in `.claude/skills/feature-build/notes.md`. Use
  `type/concept`
  and the sibling notes' `topic/` tags.

## The report's sections, in order

1. A `>[!Note]` callout: the date, the branch, the issue, the plan's path, a link to the Overview, and "built by Claude
   in ship mode".
2. `# <Feature>: Ship Report`
3. A `>[!Summary]` callout: what now works (1–2 lines), the test counts per level, and anything that was not run or not
   proved.
4. `## The endpoint`: method, route, who can call it, a short request and response example, and a table of the errors
   (case | status | code).
5. `## How it works`:
   - one Mermaid `flowchart TD`, from the request to the response: every check is a diamond, every write a box, and
     every error exit a box with its status
   - a rules table: # | rule | source | enforced where (`file` › method, plus the database constraint when one backs it
     up)
6. `## My flow vs the built flow`: only when the flow check ran. What I got right, what I missed and why it matters,
   with the same content as the chat.
7. `## Critical topics`: only when the plan has some. One line per topic: what could go wrong, how the code
   handles it, the proof (test name or "SQL experiment"), any accepted risk, and a link to its Explanations note. The
   full explanation lives in that note, never here.
8. `## What changed`: a `txt` tree of the files, each marked **New** or **Edit**, with a few words on each. A second
   tree for the files outside `src/` (spec, contract, migration).
9. `## Decisions`: one bullet per decision: what was chosen, why, and the option that was not chosen. Include the
   answers to the plan's questions.
10. `## Code worth reading`: one `###` per file that holds a real decision (2–4 files), in the order a request runs. A
   real excerpt of at most 10 lines, then 1–3 sentences on why it is built that way.
11. `## Tests`:
    - a table: level | kind | file | tests | result
    - case coverage: # | case | test (file › `it`)
    - the break check: rule broken | the test that caught it
    - **Not tested:** each case, and why that is safe. Include E2E when it was not added.
12. `## Review findings`: what the self-review fixed, and the security review's findings with its report path: which
    were fixed, and the `P-NN` ids added to `00- Security Priorities.md` for the rest.
13. `## Verify it yourself`: the commands and what each one must show, plus one request to try in Swagger UI
    (`http://localhost:3000/api-docs`).
14. `## Risks and follow-ups`: what is still open, contract gaps the feature ran into, and work for later.
15. `## Commit and PR draft`:
    - a commit message in a `txt` fence: Conventional Commits `type(scope): summary`, with the scope taken from
      `git log`, and a body of 2–3 lines on **why**
    - a PR description: what, why, how it was tested (commands that exist in `package.json`), risks, and `Closes #n`
    - one line saying the user commits and opens the PR

Keep it to about 150–250 lines; the critical topic notes don't count toward it. One fact goes in one place: never say the same thing in two sections.
