# Stack and code conventions

## Stack

Check `package.json` and `CLAUDE.md` first — never guess versions or scripts.

| Part | Choice |
| --- | --- |
| Runtime / framework | Node.js + Express 5 (async errors forward automatically to `errorHandler`) |
| Language | TypeScript (strict ESM: `.js` on relative imports, `import type`, no `enum`) |
| Database | PostgreSQL through **Prisma 8** (`src/prisma/contract.prisma`, `db.orm`, `db.sql`, `db.transaction` — follow `prisma-8` skill) |
| Validation | **Zod**, run by `validate` middleware |
| Tests | **Vitest** + **Supertest** (`npm test` for unit/route; `npm run test:db` against `db-test` for DB/race tests) |
| Code style | **Classes with constructor injection**, wired once per module; mirror the closest existing feature |

## Rules for code AI writes

- **Controllers:** arrow-function properties (keeps `this` bound). Read validated input, call service, set status, send JSON. No business logic.
- **`validate` middleware:** takes `{ body?, params?, query? }` Zod schemas, uses `safeParse`, forwards errors to `next`, puts parsed `params`/`query` on `res.locals.validated` (Express 5 `req.query` is read-only).
- **`src/prisma/db.ts`:** repository methods that can run inside a transaction take `client: DbClient = this.db` as the last parameter.
- **Cross-module boundary:** a module writes only its own tables. To read/trigger another domain, call that module's service through its `index.ts`, never its repository.
- **OpenAPI spec in the same change:** update `docs/api/` (following `.claude/rules/open-api-rules.md`) and `docs/requirements/APIs-Endpoints.md`, then run `npm run lint:api`.
- **Comments: almost none.** The user wants clean, self-explanatory code without comment clutter:
  - Prefer clear names, small functions, and named constants over comments.
  - Only write a 1-line comment when the code **cannot** explain a non-obvious trap (e.g., a race lock, a DB/library quirk, a security invariant) that a future reader might accidentally "fix" into a bug.
  - Never write comments that restate code, file/class header essays, section banners, `(plan §N)` tags, or comments inside tests.
  - All explanations and trade-offs belong in chat and `03- Decisions & Trade-Offs.md`, not in source files.

## LEARN-TODO format

For the 1–2 surgical pieces the user chooses to write (`code` mode), keep the source file spotless — **one marker line**, nothing else:

```ts
async addItem(userId: string, input: AddCartItemInput): Promise<CartResponse> {
  // LEARN-TODO: CartService.addItem
  throw new Error("LEARN-TODO: CartService.addItem");
}
```

For a user-written edge-case test:

```ts
// LEARN-TODO: rejects option from another menu item
it.todo("rejects an option that belongs to a different menu item");
```

For an `extend` edit inside existing code, put `// LEARN-TODO: <short description>` at the exact spot with **no `throw`**, so existing behavior keeps working while the new failing tests turn red until the user adds the change.

Remove all `LEARN-TODO` markers when the feature is approved.

## Temporary copy (for break-check)

Never break the user's real files during a break-check. Always work in a temporary copy and delete it afterwards (even on failure):

```sh
rsync -a --exclude node_modules --exclude dist --exclude .git --exclude .env ./ <scratchpad>/copy/
ln -s "$PWD/node_modules" <scratchpad>/copy/node_modules
```

- `.env` holds real secrets and stays out; `.env.test` comes along for DB tests.
- Break each key rule/error line one at a time in the copy and run the feature's tests. At least one test must fail **on its assertion**. Fix or add a test in the real files if a broken rule stays green.

## Verify commands

- `npm run lint` — oxlint (type-aware)
- `npm run typecheck` — TypeScript check including tests (`tsconfig.test.json`)
- `npm run build` — production compile (`dist/`)
- `npm run lint:api` — OpenAPI spec lint (when `docs/api/` changed)
- `npm test` — unit and route tests
- `npm run test:db -- <files>` — DB and race tests (only when `db-test` container is running; ask before starting it)

During `code` mode scaffolding, "declared but never read" warnings strictly inside `LEARN-TODO` stubs are expected; everything else in AI-written code must compile and pass lint cleanly.
