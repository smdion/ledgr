# Contributing to Ledgr

Thanks for helping. This page has the conventions and the commands. [`docs/RULES.md`](docs/RULES.md) has the rules, and it wins if the two differ.

## Set up

You need Node.js 26 (`.nvmrc` pins the exact version) and pnpm (`npm install -g pnpm`). PostgreSQL 16 or newer is optional.

1. Fork and clone the repo.
2. Copy `.env.example` to `.env` and set `NEXTAUTH_SECRET` and `CRON_SECRET`. The database is SQLite unless you set another. To save an integration's credentials, set `ENCRYPTION_KEY` too (`openssl rand -base64 32`). For the local setup wizard, set `ALLOW_DEV_MODE=true`.
3. Install dependencies: `pnpm install`
4. Run migrations: `pnpm db:migrate`
5. Optional: load a made-up household into the empty database: `pnpm seed`
6. Start the dev server: `pnpm dev`, then open [http://localhost:3000](http://localhost:3000)

`next dev` has no sign-in: you are an admin with `ALLOW_DEV_MODE=true`, otherwise a read-only viewer. `pnpm db:studio` opens a browser for the database. A production build (`pnpm build`) runs with `node server.js` from its standalone output, not with `pnpm start`.

## Before your first change

1. Read [RULES](docs/RULES.md). It takes about ten minutes.
2. Answer its five questions (§ Should we build or fix this?) in an issue or in the pull request. "Ledgr doesn't cover this" is a good answer to a rare case.
3. Follow one figure through the code: [DESIGN § How one paycheck is worked out](docs/DESIGN.md#2-how-one-paycheck-is-worked-out).

[DESIGN](docs/DESIGN.md) says how each part works, and [CALCULATIONS](docs/CALCULATIONS.md) lists every calculation with its source. Look things up there. You don't need to read them first.

## Make the change

1. Branch from the current version branch (its name starts with `v`), or from `main` for a pull request from a fork.
2. Change one behaviour. Delete the old way in the same change.
3. Stage it and run `pnpm gate`: lint, format, types and the tests that touch your files.
4. Open a pull request.

CI runs more than the gate. Any of these can stop a pull request:

| What stops it                              | Run it yourself                                       |
| ------------------------------------------ | ----------------------------------------------------- |
| Types, in `src`, `tests` and `scripts`     | `pnpm gate`                                           |
| Lint and format                            | `pnpm lint`, `pnpm lint:typed`                        |
| Which folder may import which              | `pnpm check:layers`                                   |
| Copied code, or code nothing uses          | `pnpm check:duplicates`, `pnpm check:dead-code`       |
| A guarded count that rose                  | `pnpm check:ratchets`                                 |
| Tests and coverage                         | `pnpm test`, `pnpm test:coverage`                     |
| Generated docs out of date                 | `pnpm docs:update`                                    |
| A calculation with no row in CALCULATIONS  | `pnpm check:calculation-register`                     |
| A page over the size limit                 | `pnpm build`, then `pnpm check:bundle`                |
| A page with twice its recorded SQL queries | `pnpm check:page-work`                                |
| Commit lines                               | `pnpm tsx scripts/check-commit.ts --range main..HEAD` |
| Migrations and tax data                    | `pnpm check:migrations`, `pnpm tax-data:check`        |
| The browser tests, and the Docker image    | `pnpm test:e2e`; CI builds the image                  |

File and function size, long sentences, the commit's type prefix and its body only warn.

## Where code goes

- **Calculations** go in `src/lib/pure/`, with no database, network, tRPC or React. There is one folder per area, such as `paycheck`, `tax` or `retirement`; the Projection's engine is in `engine/`. Check the area's folder before you add a module, and put its input and output types in a `*.types.ts` beside it. A small helper with no domain goes in `src/lib/utils/`.
- **Routers parse, call and return.** A procedure checks its input, calls a read, a service or a pure function, and returns the result. No router imports another.
- **Shared reads** go in `src/server/data/`. Work that needs the database or the network goes in `src/server/services/<area>/`.
- **`_shared.ts`** holds what two or more files of one router folder use. Nothing outside the folder imports it.
- **Components never import from `server/`,** types included. They read through tRPC hooks. A result's type is `RouterOutputs[...]` from `@/lib/trpc`, never a copy.
- **State** is either React Query (server state) or `useState` (a form, an open panel). There is no form library.
- **A save refreshes every loaded query by itself** (`src/lib/refresh-after-save.ts`), so a mutation never lists the queries to refresh. That file has the two options: wait for the new figures, or opt out because no figure can move.

```typescript
// Wrong, in a pure module: server code, which pulls in the database
import { getAllPeople } from "@/server/data/people";

// Right
import { toNumber } from "@/lib/utils/numbers";
```

What an account type does comes from `ACCOUNT_TYPE_CONFIG` (`src/lib/config/account-types.ts`) through its helpers, such as `getAllCategories()` and `categoriesWithIrsLimit()`. Never compare a category to a string, and never write out the list.

## Names and style

- TypeScript is strict. Prettier (`pnpm format`) and ESLint (`pnpm lint`) settle the rest.
- **Names are full words:** `percent`, not `pct`; `contribution`, not `contrib`. The Simulation is `simulation` in new code, never `mc`. A name already stored, or sent by an outside API, stays as it is.
- **tRPC procedures:** `get*` returns one stored item, `list*` returns several, `compute*` works something out.
- Every query has a one-line doc comment. So does a mutation that does more than its name says. `docs/API_ROUTERS.md` prints it.
- **Types:** `*Props` for a component, `*Input` and `*Result` for a procedure or calculation, `*Config` and `*Options` for settings. A plain noun names a data shape (`DeductionLine`).
- Component files are kebab-case (`my-component.tsx`). Database columns are snake_case, and their TypeScript properties are camelCase.
- Docs and text on screen follow [RULES § Writing](docs/RULES.md#writing).
- **`saxes` is pinned to an exact version.** It parses the SEC's XML, which is outside input. A new version comes only as a reviewed Dependabot pull request. Watch for that and for a `pnpm audit` advisory.

## Screens

- **Every amount goes through `formatCurrency()` or `compactCurrency()`** (`@/lib/utils/format`), so privacy mode can hide it. That includes chart axes and tooltips. A sentence the server already built goes through `maskAmountsInText()`. A hand-made `$${n.toLocaleString()}` shows the real amount while privacy is on.
- Percents and dates use `formatPercent()` and `formatDate()`. If one lacks the precision you need, extend it.
- **A colour that means something comes from `@/lib/utils/colors.ts`:** account types (`accountColor()`), tax types (`taxTypeTextColor()`), status (`STATUS_COLORS`) and chart series (`CHART_COLORS`). Never write a hex value for one in a component. A badge that isn't about an account type doesn't use an account colour.
- **Labels** come from `@/lib/config/display-labels`, one file per area.
- **Look in `src/components/ui/` first.** `EmptyState`, `HelpTip`, `PageHeader`, `QueryBoundary`, `Modal` and `Tabs` are there, among others. A chart goes in `ChartFrame` (`src/components/charts/chart-frame.tsx`).
- **A mutation hook returns its mutators directly:** `{ createX, updateX, deleteX, isPending }`. Name it for its exact domain (`useBudgetItemMutations`). It takes no callback that changes the page's state: the page waits for `mutateAsync()` and does that itself.

## Constants, inputs and tables

**Constants**

- Every default lives in one place, `src/lib/constants.ts`, screen thresholds included. A column's default uses the same constant. Demo profiles may use other values.
- A number that can't change, such as 12 months in a year, is written plainly.
- Use `safeDivide()`, `roundToCents()` and `sumBy()` from `@/lib/utils/math`.

**Inputs.** Every way to write a table checks the same things. When several mutations write one table, they share the fields.

| Value                            | Check                           |
| -------------------------------- | ------------------------------- |
| An amount for a decimal column   | `zDecimal`                      |
| A dollar amount sent as a number | `zMoneyNumber`                  |
| An account type                  | `z.enum(accountCategoryEnum())` |
| A year                           | `zYear`                         |
| A date                           | `zCalendarDate`                 |
| A month                          | `zMonthKey`                     |

All but the account type are in `@/lib/utils/zod-fields`.

**An update never writes a default over what it wasn't sent.** No field of an update's input has a zod default. An update that shares create's fields uses `updateInputOf(create)`.

**Tables**

- The PostgreSQL tables in `src/lib/db/pg/*.ts` are the source. After an edit, `pnpm db:generate` writes the migration, and `npx tsx scripts/gen-sqlite-schema.ts` rewrites the SQLite tables. Never edit those by hand.
- Dollars are `decimal(14,2)`. A money column is not null, unless blank means something.
- An enum is a `text` column with `.$type<T>()`, checked by zod. A JSON column has `.$type<T>()` too.
- A foreign key has an index. Its delete rule is `RESTRICT`; `CASCADE` is only for a child that means nothing without its parent.

## Security checks

Check these before you ask for a review:

- No raw SQL outside `src/lib/db/compat.ts`. Drizzle queries only.
- No outside text in a shell command.
- An outside service's error is cut short before a browser sees it.
- Each new mutation is an `adminProcedure`, and the button that calls it shows only to an admin (`isAdmin`).
- Anything expensive has a rate limit.
- No secret in the code.

## Tests

```bash
pnpm vitest run tests/pure/engine   # one area; use this while you work
pnpm test:watch                     # runs again as you edit
pnpm test                           # everything but the benchmarks
pnpm test:benchmarks                # the engine against published research
pnpm test:coverage                  # with the coverage limits
pnpm test:e2e                       # Playwright; needs a running app
```

Tests mirror the source folders. Each test file's header says what it covers.

| What you test                                    | Where                                                          |
| ------------------------------------------------ | -------------------------------------------------------------- |
| A calculation                                    | `tests/pure/<area>/`, no database                              |
| A procedure, with a viewer who is refused        | `tests/routers/`, through `createTestCallerFor()`              |
| A component or a hook                            | `tests/components/`, `tests/hooks/`, through `renderWithApp()` |
| A migration, a backup, a difference in databases | `tests/db/`, `tests/integration/`                              |
| A rule over the source code                      | `tests/lint/`                                                  |
| A whole page in a browser                        | `tests/e2e/`                                                   |

**Work the answer out first.** A law-based calculation gets an answer-key case, in an `answer-key-*.test.ts` file:

- The expected figure is worked by hand from the published rule, before you read the code.
- The arithmetic and the source sit beside it.
- Its title is `<area>/<id> [ROW]`, where `ROW` is its row in CALCULATIONS.
- A case the code still gets wrong is `it.fails`, with today's figure pinned beside it.

**Updating a recorded result.** Name each file, and put `-u` last:

```bash
pnpm vitest run tests/pure/engine/engine-snapshot.test.ts -u
```

A bare `-u` rewrites every snapshot in the suite. Never write a snapshot by hand. Figures pinned with `toBe` don't change with `-u`: change them from the failure message. The hand-worked cases in `engine-golden.test.ts` change only when you work them again.

`tests/baseline/` calls every query for a set of made-up households and saves the figures their pages show, by name. The names and where each is read are in `tests/baseline/headline/`: when a field moves in a response, change the line that reads it there. A restructuring leaves the saved files unchanged. A figure someone reads that isn't in the list belongs in it. When a figure moves on purpose, `LEDGR_BASELINE_WRITE=1` rewrites them. Then `pnpm tsx scripts/baseline-diff.ts` prints each figure that moved.

**Also true of every test:**

- The clock starts at one fixed moment (`tests/setup-clock.ts`), and the time zone is UTC. `pnpm test:tz` runs the date tests in Chicago.
- Both databases count. CI runs the router tests on PostgreSQL too.
- Both budget apps count. A budget feature is tested with YNAB and with Actual Budget.
- Households are made up. Never use a real one's figures.
- `src/lib/pure/` keeps 90% of statements, 80% of branches, 90% of functions and 90% of lines covered.

## Commits

One behaviour per commit, with a type prefix (`fix:`, `feat:`, `refactor:`, `test:`, `docs:`, `build:`). Say why. Add a line where it applies:

- `Figure-change: <household>: $A → $B, <cause>` when a figure moves
- `API: <procedure or field>: <change>` when a script could break; the subject then has a `!` (`fix!:`)
- `Visible: <what the user sees>` when a screen changes; the changelog is built from these

When a recorded result changes and no figure moves, write `Figure-change: none, <reason>`. When a screen's code changes and nothing looks different, write `Visible: none`.

A restructuring moves no figure and gets its own commit. The commit hook and CI check these three lines. They warn about size, the prefix and an empty body, and don't stop you.

The lint counts for casts, fallbacks, clock reads and unlabelled controls only fall. Raising one needs the maintainer, and a `Ratchet-raise: <count file> — <entry> +<N>, <reason>` line in that commit.

## Sending tax figures

The yearly tax figures live in `tax-data/us-federal/`, one file a year, and every install picks them up. You don't need the app running to change them. Cite the published document for every figure, and never use an estimate. [`tax-data/README.md`](tax-data/README.md#adding-a-year) has the steps and the format.

## Issues and licence

Open a GitHub issue with the steps, what you expected, what you saw, and your browser. Leave out your own amounts.

Your contributions are licensed under the MIT License.
