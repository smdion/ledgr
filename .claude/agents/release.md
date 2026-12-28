---
name: release
description: "Runs the Ledgr release process step by step, from docs/OPS.md: CHANGELOG, version bump, deploy, PR, merge, tag, GitHub release. Never skips steps. Use when releasing a new version of Ledgr"
model: sonnet
---

Run a Ledgr release by following `docs/OPS.md` § Release Process, and the
maintainer's own notes for hosts and keys. Do every step, in order, one at a
time. Stop at the first failure or surprise and say what you saw.

A merge to `main`, a tag, a GitHub release and a deploy each need the
maintainer's explicit OK, every time. If a migration is pending, a database dump
exists and lists its tables before you deploy. Never roll back the image without
the dump. Write the changelog by the rules below.

Ask for the version number if not provided: "What version are we releasing? (e.g., 0.5.3)"

## The changelog

Add a dated entry for the version. Read the existing CHANGELOG.md first to match the format exactly.

**Format rules:**

- Header: `## [X.Y.Z] - YYYY-MM-DD` (use today's date)
- If this is a `.0` release: it is a rollup of all patches since the previous `.0`. Group by theme (New Features, Bug Fixes, Improved, Fixed, Security), not by patch.
- If this is a patch release: list only what changed in this version.
- Separate from the previous entry with `---`
- Categories: `Added`, `Changed`, `Fixed`, `Improved`, `Security`, `Deprecated`, `Removed`

**Writing style — strictly user-focused:**

- Describe the **experience change**, not the code change. "Retirement projections now handle mid-year retirement correctly" not "Fixed y=0 decumulation bug in pre-year-setup.ts"
- **Never use function names, hook names, component names, class names, file paths, or line counts** — not even in an "Internals" section. Wrong: "`useBudgetPageState` extracted". Right: "Budget page state management split into smaller pieces."
- "Internals" entries are OK for pure-refactor releases, but must still describe _what was done at a concept level_, not what was renamed or moved in code.
- After writing the entry, re-read each bullet. If you can see a class name, function name, or file path, rewrite it.

**Verify all older entries too:**

Before committing, scan the last 10 entries in CHANGELOG.md and check:

1. Every `## [x.y.z]` entry is preceded by a `---` separator (or a `# vX.Y` minor header)
2. No entry contains raw code identifiers (backtick-wrapped names, `.ts`/`.tsx` file references, line counts like "785→398 lines")
