# Learn mode: `/race-conditions learn [topic]`

One idea at a time, shown on this project's own tables, so it sticks to code the user already knows.

## Topics

| Topic | The question it answers |
| --- | --- |
| `check-then-act` | why "check, then write" breaks, even in one Node thread |
| `lost-update` | how one write erases another, and why `x = x + 1` in SQL doesn't |
| `write-skew` | how two writes to different rows break a rule about both |
| `limits` | why "count, then insert" passes a limit (phantoms) |
| `double-submit` | retries, double clicks and webhooks; idempotency keys |
| `multi-endpoint` | two different routes racing on one row |
| `half-done` | partial state, transactions, and side effects before commit |
| `read-committed` | what a transaction does and doesn't protect, and why a conditional `UPDATE` is safe |
| `isolation` | Read Committed, Repeatable Read, Serializable, and the retry they need |
| `locks` | `FOR UPDATE`, `FOR NO KEY UPDATE`, `NOWAIT`, `SKIP LOCKED`, advisory locks |
| `deadlocks` | how a fix can create one, and why lock order prevents it |
| `testing` | proving a race with a barrier, and the trap that hangs the test |

No topic: show this table, mark the topics the vault already covers, and suggest the next one: the first uncovered
topic that the user's recent features needed.

## Steps

1. **Check the vault first.** Read `03- Development/Learning Topics/`. Note `08- Compare-and-Set and Other Concurrency
   Techniques` already covers check-then-act, compare-and-set, optimistic and pessimistic locking and unique
   constraints. Don't repeat it: link to it, and build on it.
2. **Pick the example** from this project: a rule from "Where races hide in this project" in `catalog.md`, on its real
   tables and columns from the contract. A feature that is already built teaches best, because the user knows its code.
3. **Explain in chat, short:** the problem in one line, a T1/T2 timeline on real rows, why it happens (the PostgreSQL fact
   from `catalog.md`), and the fix with its trade-off.
4. **One exercise, in chat.** Pick one kind:
   - **Predict:** give a timeline; what is in the database at the end?
   - **Spot:** give a real excerpt from this repo (at most 15 lines), or a small changed copy of one; where is the
     window?
   - **Choose:** give a race; which fix from `catalog.md`, and why not the one next to it?

   Wait for the answer. Say what is right, what is missing and why, with the source. A wrong answer gets one hint first,
   then the answer.
5. **Write the note** (below), and give its path in one line.
6. When the idea was new to the user, offer `/cv-log` in one line.

## The note

`/home/qutuz0x9/MyData/Backend-Developer/CodeBase/04- Projects/Food Delivery Clone/03- Development/Learning Topics/NN- <Title>.md`,
with `NN` continuing the folder's numbering. Copy the frontmatter shape of note `08` (`topic/postgresql`, `type/concept`,
`concept/concurrency`). Sections, in order:

1. A `>[!Note]` callout: the date, the question that led here, and links to note `08` and to the feature the example
   comes from.
2. `# <Title>`
3. A `>[!Summary]` callout: the idea in 2–3 lines.
4. `## The problem, on <table>`: the rule, the timeline table, and a Mermaid `sequenceDiagram` ("Mermaid rules" in
   `../feature-build/notes.md`).
5. `## Why PostgreSQL allows it`: the facts from `catalog.md`, quoted where it helps.
6. `## The fixes`: each one with when to use it, and this project's real code when it exists.
7. `## Gotchas`
8. `## Interview angle`: the question an interviewer asks, and a 3–4 line answer.
9. `## The exercise`: the exercise, the user's answer and the verdict.
10. `## Sources`: the links from `catalog.md` that this note used.
