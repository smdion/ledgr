# Ledgr — Working Style

## Read first

- **The rules:** `docs/RULES.md`, imported below, so every session has all of it. It says what Ledgr is, what it
  covers, and how to decide whether to build something.
- **How the app works:** `docs/DESIGN.md`. Read the section you need.
- **Choices already made:** `docs/DECISIONS.md`.
- **Conventions and commands:** `CONTRIBUTING.md`. **Install, deploy, release:** `docs/OPS.md`.

@docs/RULES.md

## The working loop

```
ask → change → gate → review → commit → push → CI → deploy
```

1. **Ask the five questions** in the RULES section on whether to build or fix. Write the answers down. If the case isn't
   common, or nobody would decide differently, the work is a "not covered" line or nothing. Stop there.
2. **Change one behaviour.** Start from a failing test. For a calculation, the expected value comes from the law or
   the source, worked before you read the code.
3. **Stage it and run `pnpm gate`.** Fix every failure.
4. **One fresh review** for a change to `src/`. Give the `reviewer` agent one line of intent and the gate's output,
   and nothing else. On a block you agree with: fix, gate again, and get one more review if the fix changed code.
   A block you disagree with goes to the maintainer. Tests-only, docs-only and generated changes need no review.
5. **Commit and push.** The message says what figure moves, what API changes and what the user sees, where any
   applies. CI runs on every push. Deploy only after it is green.

## Rules for AI sessions

- **A figure moves only with a signed table.** Before and after, in dollars, on a stated household. The maintainer
  signs it before the change lands.
- **Found something else? Ask the five questions.** If it passes, tell the maintainer in one line. If it fails, drop
  it. Don't keep a list of cases nobody meets.
- **Don't add on your own:** a setting, a note or warning, a fallback, a saved copy of a figure, a second way to
  reach a number, or a counted check. Each needs the maintainer to ask for it.
- **The old way goes in the same change.** Two ways never run side by side.
- **Fix the cause.** Ask why the bug was possible. If the same spot needs a second fix, the model is missing an
  idea: name it before writing code.
- **Say what you didn't check.** Report what ran and what didn't, plainly.

## When to consult the advisor

The `advisor` agent (`.claude/agents/advisor.md`) is for risk, once. Ask it before a change that moves a figure in
the engine, changes the schema or a migration, changes a permission gate, or rolls back a release. One round. Tell
it what you plan and why, with enough detail for it to disagree. Its sibling agents are in `.claude/agents/` too:
`release`, `reviewer`, `schema-reviewer` and `test-writer`.

## Local docs and planning

The maintainer's private docs (not shipped) hold what is next and the host specifics. Check them before starting
feature work or asking whether something is already designed.

## Project shortcuts

- **The schema is generated.** PostgreSQL is the source: tables live by domain in `src/lib/db/pg/*.ts`, re-exported
  by `src/lib/db/schema-pg.ts`. After an edit, run `npx tsx scripts/gen-sqlite-schema.ts`. Never edit
  `src/lib/db/sqlite/` or `schema-sqlite.ts` by hand.
- **After touching the engine, a router or the schema,** run `pnpm docs:verify`. It checks the generated docs:
  SCHEMA, API_ROUTERS, FIGURES, the chat's docs and the Tested column of CALCULATIONS. `pnpm docs:update` rewrites
  them. After an edit to a router or the schema, the hook in `.claude/settings.json` rewrites SCHEMA and
  API_ROUTERS only.
- **Run scoped tests** (`pnpm test tests/pure/engine`), not the whole suite. Run `pnpm lint` before committing.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
