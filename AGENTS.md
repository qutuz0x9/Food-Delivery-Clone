# Antigravity Bridge (`AGENTS.md`)

This repository uses Claude Code (`CLAUDE.md`, `.claude/`, `.mcp.json`) as the single source of truth. Never duplicate Claude instructions here.

## Source of Truth

- Read `CLAUDE.md` before editing code, changing the Prisma contract or OpenAPI spec, or answering project-structure questions.
- Read the relevant rule files in `.claude/rules/` when working in their domain:
  - `coding-conventions.md` (`src/**/*.ts`, `src/prisma/contract.prisma`)
  - `domain-rules.md` (`src/**`, `docs/api/**`)
  - `markdown.md`
  - `module-layers.md`
  - `open-api-rules.md` (`docs/api/**/*.yaml`)
  - `prisma-8.md`
  - `testing.md`
  - `typescript-setup.md` (`src/**/*.ts`, `tsconfig.json`)
- If a workflow updates project instructions, update `CLAUDE.md` (or the relevant `.claude/rules/*.md` file) directly rather than duplicating instructions here.

## Privacy Boundaries

The following git-ignored local paths contain personal notes or local secrets and must **never** be copied into tracked files, commits, or summaries outside their own folders:

- `.learning/` (personal learning notes, plans, progress, drills)
- `.apiqut/`
- `.env` and `.env.*` (except tracked `*.example` templates)
- `docs/summery`

## Skills & Tool Mapping

Project skills in `.claude/skills/` are auto-discovered by Antigravity via `.agents/skills.json`. When following instructions in `.claude/skills/*/SKILL.md` or `.claude/agents/*.md`, map Claude Code tool names to Antigravity tools:

- `Read` / `Glob` / `Grep` → `read_file` / `run_command`
- `Edit` / `MultiEdit` → `edit_file`
- `Write` → `write_file`
- `Bash` → `run_command`
- `WebSearch` / `WebFetch` → `search_web`
- Slash commands referenced in skills map to `.claude/skills/<name>/SKILL.md`.

## Dynamic Subagents

Project subagent definitions live in `.claude/agents/*.md` (currently: `code-reviewer`, `database-architect`, `github-actions-expert`, `prompt-builder`, `security-reviewer`, `team-lead-reviewer`, `test-designer`; any future `.claude/agents/*.md` files also apply).

Whenever a task matches one of these agents:
1. Read `.claude/agents/<agent-name>.md` live to get its current instructions and tool list.
2. Register and launch it via `define_subagent` + `invoke_subagent`, using the file body as `SystemPrompt` and matching tool permissions:
   - Only `Read` / `Glob` / `Grep` (or web tools) → `EnableWriteTools: false`
   - Includes `Write`, `Edit`, or `Bash` → `EnableWriteTools: true` (if the agent states it is **read-only**, keep an explicit "never create or edit files" constraint in `SystemPrompt`)
   - Includes `mcp__*` → `EnableMCPTools: true`
