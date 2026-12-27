# Ledgr — Design & Architecture

## Tech Stack

| Layer     | Technology                                    | Notes                                                |
| --------- | --------------------------------------------- | ---------------------------------------------------- |
| Framework | Next.js 16 (App Router), React 19, TypeScript | `pnpm`                                               |
| Styling   | Tailwind CSS 4 + design tokens                | Custom components in `src/components/ui/`            |
| Charts    | Recharts                                      | Loaded with `next/dynamic`                           |
| Database  | SQLite (default) or PostgreSQL                | `DATABASE_URL` picks the dialect                     |
| ORM       | Drizzle                                       | Decimals come back as strings; `toNumber()` converts |
| API       | tRPC 11 + Zod 4                               | End-to-end types and validation                      |
| Auth      | Auth.js (NextAuth v5) + OIDC (Authentik)      | Admin / viewer roles + permission add-ons            |
| Tests     | Vitest, Playwright                            | See `docs/TESTING.md`                                |
| Hosting   | Self-hosted Docker                            | Hardened compose behind a reverse proxy              |

## What's Built

- **<!-- AUTO-GEN:pages -->37<!-- /AUTO-GEN --> pages** — Dashboard, Paycheck, Budget, Savings, Portfolio, Performance, Brokerage, Benchmarks, Net Worth, Historical, Mortgage, Liabilities, Assets, Retirement (+ methodology pages), Tax Buckets, Taxes, Milestones, Recommendations, Profiles, Tools (ESPP, Relocation), Settings, Versions and more.
- **Calculators** in `lib/pure/<area>/` — paycheck, tax, budget, contribution, mortgage, net worth, savings, emergency fund, brokerage goals, Monte Carlo simulation, relocation, Coast FIRE, Social Security, Simple tax mode, the plan judge (`assessPlan`) and more.
- **The projection engine** — `lib/pure/engine/`, <!-- AUTO-GEN:engineModules -->50<!-- /AUTO-GEN --> modules; map in `engine/ARCHITECTURE.md`.
- **<!-- AUTO-GEN:primaryRouters -->31<!-- /AUTO-GEN --> primary tRPC routers + <!-- AUTO-GEN:settingsSubRouters -->4<!-- /AUTO-GEN --> settings sub-routers**, <!-- AUTO-GEN:tables -->84<!-- /AUTO-GEN -->+ tables, <!-- AUTO-GEN:migrations -->12<!-- /AUTO-GEN --> migrations (PG + SQLite).
- **Integrations** — YNAB and Actual Budget (two-way budget sync, cash, assets, savings categories), SimpleFIN (balances, holdings, transactions), Tiingo prices, SEC fund facts. Budget-linked data spans cash, portfolio accounts, the mortgage (property value and loan balance), other assets and liabilities, budget categories and sinking funds. All of it flows into net worth, historical and finalize-year figures.

Two patterns shape everything (rules in RULES.md): account-type behavior is **declared in config** (`ACCOUNT_TYPE_CONFIG` — a new account type is meant to be one entry; see RULES.md § Known Gaps), and the engine is **one pure module per concern** behind an orchestrator.

## Financial Philosophy

Three communities shape the app's design:

**YNAB:** Give Every Dollar a Job. Embrace True Expenses (large infrequent costs broken into monthly savings). Roll With the Punches (multi-tier budgets adapt immediately). Age Your Money (income replacement fund). Integrates with YNAB API for transaction tracking — this app is the strategic layer on top.

**The Money Guy Show:** Financial Order of Operations. Money Guy's checkpoints by age (liquid investments as a multiple of gross income). 25% savings rate target. Tax-bucket diversification (Roth / Traditional / After-Tax / HSA) as a first-class feature.

**Bogleheads:** Keep it simple (account-level balances, not individual funds). Stay the course (show the full long-term history). Tax-efficient fund placement. Low costs.

---

## The #1 Design Principle: Adaptability

> Financial situations change, and this app must adapt.

Every data model, UI component and calculation is designed so that change is easy and expected.

1. **Nothing is hardcoded that could change.** Contribution limits, tax brackets, budget categories, savings buckets, account types — all configurable data, never constants in code.
2. **Entities are generic, not special-cased.** Contribution accounts are one generic system — adding a 529 plan is one config entry, not new code (the target; see RULES.md § Known Gaps).
3. **Budget profiles are fully user-created.** Not hard-wired scenarios.
4. **Savings buckets are user-defined.** Users can add, rename, archive, or remove goals.
5. **Retirement Profiles are user-created and independent.** Each holds its own assumptions: withdrawal strategy, Retirement budget, FI rate and each person's ages. A Plan is a saved set of profiles, one of each kind.
6. **The calculation engine is modular.** Each calculator takes inputs and returns outputs with no hidden dependencies.
7. **Job changes are a first-class event.** Old job gets an end date, new job starts. Historical data preserved.
8. **Year-over-year limits are versioned.** IRS limits, tax brackets — all keyed by year in the DB. Figures set by law and not indexed (the NIIT thresholds, penalty rates and ages, the RMD table) live in code, each cited (`src/lib/config/`, `lib/constants.ts`); Settings → Reference Data → Fixed by Law lists the single figures (`lib/config/fixed-by-law.ts`).

---

## Project Structure

Run `ls src/lib/ src/components/ src/server/routers/` for the live layout.
Key concept → directory map:

| Concept                            | Directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calculators (pure)                 | `src/lib/pure/<area>/`: accounts (the tax buckets in `accounts/tax-buckets/`), advice, budget, contributions, debts, household, investments, net-worth, paycheck, retirement, savings, simulation, sync, tax. The engine payload's pure steps sit in their area: the tax year and parameters in `tax/` (`resolve-tax-year.ts`, `resolve-tax-params.ts`), contribution caps in `contributions/` (`cap-contributions.ts`), the projection settings in `retirement/` (`projection-settings.ts`)                                                                                                                                                                                                                                                          |
| Engine modules                     | `src/lib/pure/engine/` (<!-- AUTO-GEN:engineModules -->50<!-- /AUTO-GEN --> modules), with the year handlers' stages in `projection-year-handlers/`, the per-account ledger in `individual-accounts/` and the routing modes in `withdrawal-routing/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Calculator I/O types               | `src/lib/pure/<area>/*.types.ts` beside each calculator; the engine's in `src/lib/pure/engine/types/` (no barrel)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Shared utilities                   | `src/lib/utils/` (dates, formatting, math; no domain logic)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Config tables (declare)            | `src/lib/config/` (account types, tax, RMD, IRMAA, ACA)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| DB schema                          | `src/lib/db/pg/*.ts` (re-exported by `schema-pg.ts`; <!-- AUTO-GEN:tables -->84<!-- /AUTO-GEN -->+ tables)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Stored shapes, migrations, backups | `src/lib/db/shapes/` (the stored JSON schemas and salary-entry shapes), `src/lib/db/migrate/` (data-converting migrations, shipped reference data), `src/lib/db/backup/` (the backup file, its transforms, restore); the stored-shape readers are `src/lib/db/stored-*.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Shared server reads                | `src/server/data/` (one read per table or subject, shared by routers and services)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Server services                    | `src/server/services/<area>/`: composition that needs I/O (reads, then pure calculators), shared by routers. `projection/projection-run.ts` builds a projection's engine input (its steps in `projection/engine-payload/`), beside the strategy, relocation and Coast FIRE services; the Simulation's run is `simulation/monte-carlo-projection.ts`; budget-API push and pull and the SimpleFIN sync are in `sync/` (`sync/simplefin/`); the mortgage summary and other liabilities in `debts/`                                                                                                                                                                                                                                                       |
| tRPC routers                       | `src/server/routers/` (<!-- AUTO-GEN:primaryRouters -->31<!-- /AUTO-GEN --> primary + <!-- AUTO-GEN:settingsSubRouters -->4<!-- /AUTO-GEN --> settings sub-routers); the `net-worth/` folder is mounted as `netWorth`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Auth + tRPC middleware             | `src/server/auth.ts`, `src/server/trpc.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Pages (App Router)                 | `src/app/(dashboard)/` (<!-- AUTO-GEN:pages -->37<!-- /AUTO-GEN --> pages)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Shared UI primitives               | `src/components/ui/` (<!-- AUTO-GEN:uiComponents -->57<!-- /AUTO-GEN --> components)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Domain components                  | `src/components/{paycheck,budget,savings,net-worth,performance,debts,settings,profiles,contributions}/` — paycheck (<!-- AUTO-GEN:paycheckComponents -->16<!-- /AUTO-GEN -->), budget (<!-- AUTO-GEN:budgetComponents -->25<!-- /AUTO-GEN -->), savings (<!-- AUTO-GEN:savingsComponents -->30<!-- /AUTO-GEN -->), net-worth (<!-- AUTO-GEN:networthComponents -->15<!-- /AUTO-GEN -->), performance (<!-- AUTO-GEN:performanceComponents -->25<!-- /AUTO-GEN -->), debts (<!-- AUTO-GEN:mortgageComponents -->14<!-- /AUTO-GEN -->), settings (<!-- AUTO-GEN:settingsComponents -->37<!-- /AUTO-GEN -->); profiles (the Profiles page: contribution, salary, retirement, savings and What-If parts), contributions (contribution accounts and cards) |
| Dashboard cards                    | `src/components/dashboard/` (<!-- AUTO-GEN:dashboardCards -->20<!-- /AUTO-GEN --> cards)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Budget API clients                 | `src/lib/budget-api/` (YNAB + Actual)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Migrations                         | `drizzle/` + `drizzle-sqlite/` (<!-- AUTO-GEN:migrations -->12<!-- /AUTO-GEN --> migrations, baseline included; PG in `drizzle/`, SQLite in `drizzle-sqlite/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Scripts                            | `scripts/` (seed, validate, verify-docs, release)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Tests                              | `tests/` (Vitest)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Docs                               | `docs/RULES.md`, `docs/DESIGN.md`, `docs/TESTING.md`, `docs/OPS.md`, [`docs/CALCULATIONS.md`](CALCULATIONS.md) (every calculation: function, authority, tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

---

## Architecture Decisions

### tRPC (not REST)

Single-frontend, single-backend app with two users. tRPC gives end-to-end type safety, zero boilerplate, automatic Zod validation.

**Middleware:**

- `publicProcedure` → no auth (health check)
- `protectedProcedure` → valid session required (all queries)
- `adminProcedure` → Admin role + mutation logging
- `withPermission(p)` → factory producing permission-gated procedures (admin always passes)

### Authentication & RBAC

Auth.js with Authentik OIDC or a local admin (`local_admins`).

- **Sign-in methods.** Local admin is the default install's sign-in (Authentik is optional). Under Authentik it stays registered on purpose, as the break-glass sign-in (decision A9). Dev Login (any name, no password) is registered only in development builds. A token is accepted only with the `authMethod` its provider stamped at sign-in.
- **Build mode.** `src/server/auth-mode.ts` answers once whether this is a development build, and whether requests skip sign-in (`next dev` only).
- **Session length.** A session ends 4 hours after sign-in however active (`capSessionAge` in `auth.config.ts`, which the proxy's refresh and `auth.ts` both run). So an Authentik group change reaches every session within 4 hours.
- **Throttle.** `src/server/local-admin-login.ts` throttles local-admin sign-ins. It counts each attempt before the password check (so parallel requests can't slip past), per client address (`clientAddress`, as the API rate limit keys it) and per email. A sign-in clears both. After 5 attempts an address is refused. After 10, an email is refused from any address that already has an attempt in the window, so the admin can still sign in from a clean address. Each lock ends 15 minutes after its first attempt. An unknown email costs the same scrypt check, and no password is logged.

**Base roles:** `admin` | `viewer`

- **Admin**: Full access (implicitly has all permissions)
- **Viewer**: Read-only baseline

**Permission addons** (independent, mix-and-match via Authentik groups). A group that several permissions name grants all of them:

| Authentik Group              | Permission            | Grants                                                                                                                                                                                     |
| ---------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ledgr-admin`                | (admin role)          | Full access to everything                                                                                                                                                                  |
| `ledgr-scenario`             | `scenario`            | Create/edit/delete Plans (sets of profiles)                                                                                                                                                |
| `ledgr-contribution-profile` | `contributionProfile` | Contribution and Salary Profiles — every Salary Profile entry field (incl. W-4, pay schedule, where the bonus goes) — and making either active                                             |
| `ledgr-version`              | `version`             | Create, restore, import, delete saved versions (backups); a non-admin's restore or import keeps today's logins, access and chat settings and credentials, and their export leaves them out |
| `ledgr-portfolio`            | `portfolio`           | Create/delete portfolio snapshots; add/edit an account's sub-accounts                                                                                                                      |
| `ledgr-performance`          | `performance`         | Manage performance accounts + account performance                                                                                                                                          |
| `ledgr-budget`               | `budget`              | Edit budget items, columns, profiles                                                                                                                                                       |
| `ledgr-savings`              | `savings`             | Manage savings goals, transactions, allocations                                                                                                                                            |
| `ledgr-brokerage`            | `brokerage`           | Manage brokerage goals, planned transactions and the annual contribution increase                                                                                                          |
| `ledgr-sync`                 | `sync`                | Trigger budget API sync operations (connecting YNAB or Actual is admin-only)                                                                                                               |

`src/proxy.ts` sends a page request with no session to `/login` (its `authorized` callback; DEMO_ONLY and `next dev` skip it), and the `(dashboard)` layout checks the session again with the full config. Permission enforcement is at tRPC procedure level, and API routes check for themselves. UI gating via `UserContext` (`useUser()`, `hasPermission()`, `isAdmin()`).

### Server/Client Component Boundary

| Layer                 | Type                    | Examples                   |
| --------------------- | ----------------------- | -------------------------- |
| Page shells           | Server (`page.tsx`)     | Data prefetching, layout   |
| Dashboard layout      | Server (`layout.tsx`)   | Auth wrapper, sidebar      |
| Charts, tables, forms | Client (`'use client'`) | All interactive components |

### Privacy Mode

An eye button in the sidebar hides every dollar amount (Actual Budget's "hide" mode). The choice is stored in the `ledgr-privacy` cookie, so the server sees it.

- **Masking.** `formatCurrency` / `compactCurrency` return `maskedAmount()` while a module-level flag is on: `$` plus 3–8 (compact: 2–3) squiggle glyphs. Length and glyphs come from a hash of the value and a per-page-load random salt — stable across re-renders, different after a reload, and never derived from the amount's digits. `maskAmountsInText()` does the same for amounts inside pre-built sentences (engine warnings, report narratives); the engine itself stays pure.
- **Never set the flag on the server.** The format module is shared by every request there. `PrivacyProvider` (`lib/context/privacy-context.tsx`) sets it during the first browser render, from the cookie the dashboard layout read.
- **No amounts in server HTML.** Pages that prefetch data for hydration use `prefetchForPage()` (`server/trpc-server.ts`), and the dashboard layout prefetches the shell's queries with `prefetchForShell()`; both skip the prefetch when the cookie is set, so the first HTML has loading states instead of amounts. New prefetching pages must use them, not `createServerHelpers` directly.
- **Toggling remounts the page.** `DashboardShell` keys its content on the privacy state so every formatter re-runs; the React Query cache survives (no refetch) but unsaved inline-edit state on the open page resets.
- **The squiggle font.** `maskedAmount()` emits Private Use Area characters U+E000–E007, drawn by `src/app/fonts/ledgr-redacted.woff2` (generated by `scripts/gen-redacted-font.py`; family "Ledgr Redacted"). `globals.css` appends that family to Tailwind's `--default-font-family` / `--default-mono-font-family` and the `.font-sans` / `.font-mono` utilities, so it only draws those code points. Not next/font's `fallback` option (it drops the size-adjusted Plex fallback) and not extra faces on the Plex family (Chrome skips faces with different weight descriptors).
- **Deliberately not masked:** percentages, counts, dates, editable inputs, growth ratios such as the Retirement card's Growth benchmark (`data-privacy-visible`), exports, and the `+` / `-` direction signs components print next to an amount.
- **Guard.** `tests/e2e/privacy-mode.spec.ts` visits every route with the cookie set and fails on any rendered `$<digit>`.

### Settings Architecture

Each page owns its domain's settings inline (§ Settings Belong on Their Pages has the mapping). The central Settings page holds only cross-cutting data, in the tabs and sections `lib/config/settings-sections.ts` lists: General (people, household, the Retirement page's auto-load switches, the living-costs mapping, data sources), Reference Data (IRS limits, tax/LTCG brackets, IRMAA, ACA/FPL, growth rates and glide paths, the figures fixed by law), Integrations, and for admins Access Control and Debug.

---

## Color System

`lib/utils/colors.ts` holds every account type and tax treatment color. No component hardcodes a Tailwind color class for these domains.

### Account Types (contribution accounts, bars, badges)

| Type      | Fill       | Light      | Border     | Text       |
| --------- | ---------- | ---------- | ---------- | ---------- |
| 401k      | blue-600   | blue-100   | blue-300   | blue-700   |
| 403b      | indigo-600 | indigo-100 | indigo-300 | indigo-700 |
| IRA       | purple-600 | purple-100 | purple-300 | purple-700 |
| HSA       | teal-600   | teal-100   | teal-300   | teal-700   |
| Brokerage | amber-600  | amber-100  | amber-300  | amber-700  |

Helpers: `accountColor()`, `accountMatchColor()`, `accountBorderColor()`, `accountTextColor()`

### Tax Treatments (portfolio breakdowns, retirement projections)

| Type        | Key      | Fill (bars) | Text (labels) | Label       |
| ----------- | -------- | ----------- | ------------- | ----------- |
| Traditional | preTax   | blue-500    | blue-600      | Traditional |
| Roth        | taxFree  | violet-500  | purple-600    | Roth        |
| HSA         | hsa      | emerald-500 | green-600     | HSA         |
| After-tax   | afterTax | orange-500  | orange-600    | After-tax   |

Helpers: `taxTypeTextColor()`, `taxTypeLabel()` (reads `TAX_TYPE_LABELS` in `lib/config/display-labels/tax-treatments.ts`); bar fills read `TAX_TYPE_COLORS[key].bg`

**Label convention:** The DB stores IRS bucket keys (`preTax`/`taxFree`/`hsa`/`afterTax`). The UI shows `taxTypeLabel()`: `preTax → "Traditional"`, `taxFree → "Roth"`, the terms on statements, 401k enrollment and finance articles. `TAX_BUCKET_DESCRIPTIONS` tooltips give the IRS-level context (e.g. "Traditional (pre-tax) contributions..."). Payroll terms like "Pre-Tax Deductions" on pay stubs are payroll section headers, a different concept, and keep their name.

### Design Rules

- Account types and tax treatments use distinct hue families — no overlap
- Generic UI badges (BG, PC, etc.) use indigo or gray to avoid collision
- **Contrast floor (WCAG 1.4.11):** a data-carrying chart stroke or its legend swatch must clear 3:1 against the card background (and against any fill it's drawn over) in **both** themes. A single `CHART_COLORS` hex often can't. A chart reads its colours from `chartTheme(dark)` (`lib/utils/chart-theme.ts`). It is `CHART_COLORS` with each line's dark shade and gain and loss (-600, remapped in dark). Its axis is text-muted, its grid surface-strong and its tooltip surface-elevated. The charts `tests/lint/chart-theme.test.ts` lists still read `CHART_COLORS` until they move. So do `chart-defaults.tsx`'s grid and axis props. Decorative reference/zero lines are exempt.
- **Charts render in `ChartFrame`** (`components/charts/chart-frame.tsx`; `ratchet/no-raw-chart-container` counts a `ResponsiveContainer` anywhere else). It keeps Recharts' keyboard layer on, names the chart `role="img"` and points `aria-describedby` at an sr-only summary, which the chart's pure `<chart>.summary.ts` builds only from values the chart plots, formatted as its tooltip shows them: never a figure it doesn't show. A hand-drawn chart (no Recharts) sets `role="img"` itself and points at the same sr-only `ChartSummaryText`.
- Account type colors are derived from `ACCOUNT_TYPE_CONFIG` — a `colors` block wires a new account type into `colors.ts` helpers, and its `chartHex` into `CATEGORY_CHART_HEX`, which adds only ESPP and pension
- **Account scope:** "All accounts" = every account from the latest balance snapshot. "Retirement accounts" = only accounts with `parentCategory = 'Retirement'`. Retirement ⊂ all accounts (§ Account Categories: "Portfolio money" is the other part).
- **Disclaimer:** named pages and the report carry "Estimates from the figures and assumptions you entered. Not financial, tax or legal advice."
- **One failure rule for loads and saves:** show the server's own sentence, else "Couldn't load <what>. Try again." with a Retry. The raw error is logged. A slow load shows no Retry. A failure's Retry is disabled while it retries.
- **Cards never move when a row opens.** Opening a row expands within its card and shifts no other card.
- **Data freshness:** A global sidebar indicator shows when balance and performance data were last updated. Individual pages do not duplicate this information.
- **ID-based entity matching:** All cross-entity references use stable database IDs, never display names or labels. An account mapping resolves by its typed id (`performanceAccountId`, `assetId`, `debtId`, or `loanId` with `loanMapType`); its `localId` (`"performance:{id}" | "asset:{id}" | "debt:{id}" | "mortgage:{loanId}:{type}"`) names the same target, and the pseudo-accounts `"cash"` and `"creditCard"` are matched by `localId` alone. The pull skips a mapping without a typed id, with a warning. A portfolio mapping links one owner's part of an account, and also holds `ownerPersonId`. An account that later gains a second owner keeps the first owner's part linked, and the new part needs its own link. A mapping saved before that key has only its saved name to pick the part (`mappedAccounts`, the one exception to this rule). When that name fits no single part, the mapping stands for the whole account. A snapshot push sends each budget account the parts linked to it, each once (`linkedByRemote`, which the preview's totals read too). It refuses, and sends nothing, when it is unclear where a part goes (`unclearLinks`). That is a part two budget accounts would both get. It is also a mapping whose owner has no part while the account holds a part with no mapping. Savings goals match by `goalId`, mortgage results carry `loanId`, asset class overrides/correlations/glide paths use numeric `id` keys, and person/owner matching uses `ownerPersonId`. Display names are cached in `localName` (mappings) or computed via `accountDisplayName()` — but otherwise never used for identity resolution.

---

## Portfolio ↔ Performance Integration

### Data Flow

```
Portfolio Snapshot (weekly balance entry)
    ↓ auto-updates ending_balance
Performance: account_performance (current year rows)
    ↓ category rollups
Performance: annual_performance (computed sums)
```

### Performance Accounts

Master registry of investment accounts (`performance_accounts` table). Each is self-describing with `accountType`, `subType`, `label`, and `ownerPersonId` columns. Each spans all years and links to both `account_performance` (historical tracking) and `portfolio_accounts` (snapshot rows) via FK.

Portfolio snapshots are more granular than performance accounts — multiple snapshot rows map to one performance account (e.g., 401k Roth + 401k Trad + Employer Match → one "Alice 401k (Fidelity)" performance account).

#### Account Naming

`accountLabel` is **server-computed** via `buildAccountLabel()` using the formula: `{Owner} {Label?} {SubType || Type} ({Institution})`. Examples:

- Alice + 401k + Fidelity → `"Alice 401k (Fidelity)"`
- Bob + HSA + Voya → `"Bob HSA (Voya)"`
- Joint + IRA + Vanguard → `"IRA (Vanguard)"`
- Joint + brokerage + "Long Term" label + Vanguard → `"Long Term Brokerage (Vanguard)"`
- Bob + brokerage + ESPP subType + Ridgeway → `"Bob ESPP (Ridgeway)"`

`displayName` is an optional user override. All display uses `accountDisplayName()` from `lib/utils/account-name.ts`, which returns `displayName` (if set) → the label built from its parts when the owner is known → the stored `accountLabel` → construction with no owner. Every router and component must use this helper — no inline `displayName ?? accountLabel` ternaries. The helper's `label` is a required key, so a row cannot leave it out unseen. A snapshot or contribution row with no label of its own takes its tracked account's.

#### Sub-accounts and SimpleFIN links

A sub-account is a snapshot row's identity — tracked account + tax type + kind (`subType`) + owner — built by `snapshotAccountKey()` (`lib/pure/accounts/portfolio.ts`). There is no sub-account table: sub-accounts exist only as snapshot rows, and the key is how a row is recognised across snapshots (e.g. carrying forward "inactive"). The owner is part of it because a joint account holds each person's money separately (two people's Roth rows in one joint IRA are two sub-accounts). The free-text `label` is display-only and not part of it.

An account that SimpleFIN re-reports under a new id keeps its row (links, sub-account, inclusion, history). It is adopted, or an unlinked duplicate is merged into it. This needs a unique same-institution, same-name match. The old row must also have gone unreported for 24 hours, so a silent drop never merges two accounts irreversibly. SimpleFIN settings also offers "merge into" on a new unlinked account that has candidates, ambiguous matches included. The user's choice merges at once; the automatic merge is the fallback.

Institutions report sub-accounts as separate accounts (Vanguard: one Roth IRA, Traditional IRA and Rollover IRA per person). A SimpleFIN account therefore links to a tracked account and, optionally, one of its sub-accounts (`simplefin_accounts.linked_sub_key`; null = the whole account, e.g. a workplace plan that reports every tax bucket as one account). Links are suggested from institution + account kind (`lib/config/simplefin-account-kinds.ts`) + balance closeness, assigned to minimise the total balance gap, never taking an already-linked sub-account, and only applied when the household confirms. A link whose sub-account leaves the latest snapshot is kept, flagged, and counts for the whole account meanwhile.

#### SimpleFIN investment data

- **Precision.** Money is `decimal(14,2)` everywhere, as elsewhere in Ledgr. Share counts and per-share figures (`holding_observations.shares`, `avg_cost_per_share`) are `decimal(20,8)`: funds report fractional shares to 3–6 places and a per-share cost to more, and shares × price must reproduce the institution's value to the cent. Never round shares to money precision.
- **Which accounts count.** A SimpleFIN account feeds its tracked account only when it's linked _and_ checked (`countsAsFeed` in `lib/pure/sync/simplefin-feeds.ts`; SQL form `countedFeed`). An unchecked account keeps its link but is ignored by every total, comparison, fill and check; its tracked account goes by its manual snapshot balance. HSA card-spending redaction still follows the link.
- **Comparing live with a snapshot** needs the live balance to cover the whole account the way the snapshot does (`liveCoversAccount`): every part linked (or a whole-account feed), and no feed whose money sits outside a part.
- **Fill from SimpleFIN** (snapshots, Performance, Basis) is suggest-then-save. What a saved fill counted is an app-setting ledger per year (`server/services/sync/fill-ledger.ts`): each row's baseline day plus the transaction ids counted and how (`kind`, conversion flag), so late, newly settled or reclassified rows are corrected rather than missed or double counted. Once a year is over, the Performance fill gives no ending balance for it, because a feed holds only its latest balance.
- **SimpleFIN is a helper; manual updates are authoritative.** The weekly balance, portfolio snapshots, Performance entries and year-end finalize are the record. SimpleFIN only shows change between them and suggests fills the user accepts or overrides. A stale or older report never overwrites a newer one, and a suggestion that can be short says so. SimpleFIN work adds no stored gap bookkeeping or paused checks to make it a record. A portfolio snapshot is the most accurate figure: a feed replaces it only from a strictly later close.
- **Fills work in totals, not transactions.** Each transaction counts as Ledgr's best guess (built-in rules, transfer matching); the household corrects a total in the form if it looks off, as from a statement. A deposit into an account whose Performance figures that year already record money rolled in from another tracked account (`recordedMoveDeposits`) is left out of a fill — counting it as a contribution too would count the money twice — and the account's note says how much. Splitting a deposit's employer / Roth parts is done on the period's totals, not per deposit.

### Snapshot Display (Grouped by Performance Account)

Portfolio snapshot history and the new snapshot form group rows by their parent `performanceAccount`, sorted by institution then account name. Each group shows a header with the account name (via `accountDisplayName()`) and a subtotal, with indented sub-rows beneath.

**Sub-row labels** follow two rules:

1. **Owner prefix**: Shown only when the performance account is joint (no individual owner) AND sub-rows have different `ownerPersonId` values. Example: "IRA (Vanguard)" has sub-rows "Alice — Roth" and "Bob — Roth".
2. **Sub-account type**: `label` (a free-text user override on the portfolio row) takes precedence over `subType` when set. Otherwise, when `subType` is present (e.g., "Rollover", "Employer Match", "ESPP"), it's shown with the tax type in parentheses. When both are null, the raw `accountType` is shown only if it differs from the parent performance account's type — otherwise just the tax type label.

**Example output:**

```
Alice 401k (Fidelity)                             $180,000.00
    Roth                                              $75,000.00
    Traditional                                          $500.00
    Employer Match (Traditional)                     $20,000.00
    Rollover (Traditional)                           $84,500.00

IRA (Vanguard)                                    $260,000.00
    Alice — Roth                                    $90,000.00
    Bob — Roth                                     $170,000.00
```

**Data flow**: The `netWorth.listSnapshots` query LEFT JOINs `performanceAccounts` and `people` to return `perfAccountType`, `perfOwnerPersonId`, `ownerName`, and `subType` per portfolio row. Each row also carries `trackedAccountName`, its account's name as every page shows it (`loadTrackedAccountNames`, built from its parts' owners). Grouping logic lives in the component (`groupByPerformanceAccount()` for history, `groupFormRows()` for the new snapshot form).

### Current Year vs Finalized Years

- **Finalized years:** stored as-is, trusted as source data
- **Current year:** `ending_balance` follows that year's last snapshot, also once the calendar has moved on; other fields are entered (or filled from SimpleFIN); shown "In Progress"
- **A new snapshot starts from the last one on or before its date** (`startRows`), and the save checks its rows against the same one (`getPreviousRows`). An open account only the latest snapshot holds starts blank and isn't saved while it is blank. With no snapshot on or before the date, every open account starts blank. A typed amount stays when the date changes. A closed account the earlier snapshot holds is saved as $0. One it lacks isn't listed.
- **A snapshot dated before today** (the household's day) neither pulls balances from the budget app nor pushes to it when it is created (`createPortfolioSnapshot`). The form offers it no SimpleFIN fill. Both know only today's balances. An older portfolio link can still pull. `pulledShares` then shares the budget account's balance over its linked parts, for the new snapshot and for Brokerage alike. A budget account with an unclear link gives nothing (`unclearLinks`, the push's own rule).

### Row Synthesis

For years with `account_performance` data but missing `annual_performance` category rows, synthetic rows are computed at read time. Single-category years copy from the stored annual row to avoid account-level sum discrepancies.

### Return % (Simple Dietz, midpoint weighting)

```
return = gain_loss / (beginning_balance + (contributions + rollovers - distributions - fees) / 2)
```

`contributions` (total_contributions) already includes employer money for
every account type — do not add employer_contributions again. See
`computeReturn()` in `src/lib/pure/investments/returns.ts`, the single canonical
implementation.

On finalized rollup (`annual_performance`) rows the stored value is trusted and nulls are computed (`storedOrComputedReturn`, by every reader); per-account returns are always computed. Division-by-zero returns null. A computed return too large for the column (±10,000% or more) is stored as null, so its readers compute it.

The denominator is the year's capital (`returnCapital`, read from the row's flows). Capital below zero means more money left than the year held on average. Its return is real arithmetic but not a meaningful return (`returnCapitalState`). The Performance tables show such a return as computed, with a note. A year with zero capital shows a dash, with a note. Linked and annualized returns leave out every year whose capital is not above zero (`linkableReturn`).

An edit to a finalized year's account rows keeps the stored return's basis (`rebaseLockedReturn`): the capital it was measured against (gain ÷ return) moves only by the capital the edit moved, weighted as above. With no stored return, a zero return or a zero gain, the return is computed from the new figures.

An edit to a finalized category row's own figures (`performance.updateAnnual`) takes the account edit's path, so its return keeps its basis the same way. An edit to an open category row's flows clears its stored return, so its readers compute it (`storedReturnAfterEdit`). A return sent with the edit is stored as sent. An edit that moves no flow the return reads keeps the stored return.

### Finalization Flow

1. "Close [year]" on Performance opens a window (`close-year-window.tsx`). Steps 1 and 2 are the New Snapshot and Update Performance forms, and each saves as it goes. Balances are dated Dec 31, or today before it. Step 3 corrects that year's cash, home value, other debts and income.
2. Step 4 shows everything, then closes. The save takes the figures it showed, or what `loadYearCloseFigures` finds. Category totals are always the sum of their accounts. Missing pay or a missing linked account never stops it. An income that isn't known is stored as null. The review counts the missing accounts. When the record would say the Simulation hasn't run, the review says so and links to the Retirement page in a new tab.
3. Set `is_finalized = true`, `is_current_year = false`
4. Write point-in-time derived data to `net_worth_annual`. `portfolio_by_tax_location` groups a snapshot's `portfolio_accounts` by `parent_category` + `tax_type`. That is the year's own last snapshot, else the one nearest Dec 31. Write what today's plan and pay say to `year_close_records` (§ Data Model Principles, 4), for the year in progress or the one just ended. An older year gets no record. A reading that fails is recorded as missing and never stops the close.
5. Auto-create next year's rows with `beginning_balance = ending_balance`

**Finalization captures point-in-time state.** `net_worth_annual` is the authoritative source for all historical year-level financial data. Portfolio snapshots and performance records are the raw inputs; `net_worth_annual` is the finalized output. Data that cannot be reconstructed from current state (e.g., tax location from a snapshot that may later be pruned) must be stored at finalization time.

**`buildYearEndHistory()` is the single reader** of year-level financial data: § Historical as Single Source of Truth has the rule and its exceptions.

---

## Calculator Architecture

Each calculator follows the same pattern:

```typescript
// lib/pure/<area>/xxx.types.ts — the calculator's I/O types, decoupled from Drizzle
type XxxInput = { /* all number, never Drizzle string */ asOfDate: Date; };
type XxxResult = { /* outputs */ warnings: string[]; };

// lib/pure/<area>/xxx.ts — pure function
export function calculateXxx(input: XxxInput): XxxResult { ... }
```

**tRPC routers** read through `src/server/data/` (shared reads) and `src/server/services/` (composition that needs I/O), convert strings via `toNumber()`, call calculators, return typed results.

### Key Calculators

| Calculator       | Key Output                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Paycheck         | Per-period breakdown, year schedule (SS cap transition), bonus estimate                                                                                                                                                                                       |
| Tax              | Effective/marginal rates, total liability                                                                                                                                                                                                                     |
| Budget           | Tier totals, essential/discretionary split                                                                                                                                                                                                                    |
| Contribution     | Utilization %, savings rate vs 25% target, "money left on table"                                                                                                                                                                                              |
| Mortgage         | Amortization schedule, payoff projection, interest savings                                                                                                                                                                                                    |
| Engine (modular) | Unified accumulation + distribution projection with bracket-filling withdrawals, RMDs, Roth conversions, SS tax torpedo, LTCG brackets, Guyton-Klinger guardrails, IRMAA/ACA awareness                                                                        |
| Net Worth        | Wealth Score, FI progress, tax-bucket allocation                                                                                                                                                                                                              |
| Milestones       | `lib/pure/advice/milestones/milestones.ts` `evaluateMilestones()` — every Money Guy / Bogleheads / Fidelity rule and custom goal judged once (status, reached year from history, expected year from the projection); thresholds in `lib/config/milestones.ts` |
| Savings          | Months of coverage, goal projections                                                                                                                                                                                                                          |
| E-Fund           | Essential expense coverage months                                                                                                                                                                                                                             |
| Brokerage Goals  | View enricher: maps engine projection to per-goal status (funded/shortfall/tax cost)                                                                                                                                                                          |
| Monte Carlo      | The Simulation: random-return trials with asset class correlations, glide path allocations and configurable presets (§ Simulation has the trial counts)                                                                                                       |
| Random           | Distribution utilities (normal, log-normal) for the Simulation, an uncentred run's own rate (`portfolioMedianRate`) and the shown return and volatility (`blendedReturnStats`)                                                                                |
| Relocation       | Budget comparison, FI target/age impact, earliest safe relocation, large purchase modeling                                                                                                                                                                    |

### Relocation Calculator

The relocation decision tool compares two budget scenarios. The analysis card (`lib/pure/retirement/relocation.ts`) holds today's figures; the FI projection (`relocation-projection.ts`) holds every year-by-year figure:

- **Core**: The card computes the expense delta, what is left over after spending, and the FI target under each scenario. The FI projection finds the earliest safe move and the portfolio it needs. The move the page shows is the planned move year, else the earliest safe move (`shownMove`). The table's Move columns are that move's run. When no move works, they show a move now. Each side's "Retire" year and the purchases' figure come from the runs the table's columns show.
- **Year adjustments**: Override relocation expenses for specific years (phase-in, cost cuts). An adjustment is a typed monthly amount, or a Budget Profile and column. A saved scenario stores them. The profile and column are one optional value, `budget: { profileId, column }`, and one reader reads it (`yearAdjustmentBudget`). A stored column of null reads as "no column", and the save refuses it. `monthlyExpenses` is only the typed amount, read when `budget` is absent. Tag 0033 converts the two older keys, `profileId` and `budgetColumn`. Until v0.12 both Relocation inputs also read those keys, for a page opened before the upgrade (`withGroupedBudget`, the tag's frozen entry map).
- **A scenario's spending** is its typed monthly amount, else its Budget Profile's column. The column's linked lines resolve under the scenario's own Contribution Profile and the request's Salary Profile (`resolveLinkedBudgetItemAmounts`). One total, `computeBudgetAnnualTotal`, sums them: a weighted profile weighs every column by its months, and a column past the profile's reads its last. The FI projection's base budget reads that total in the engine payload (`resolvePhaseExpenses`). The analysis card and every year adjustment read it from the profile's column totals (`scenarioMonthlySpending`, `lib/pure/retirement/relocation-spending.ts`), so both get one figure. Each scenario's picker lists those totals as that scenario spends them (`budgetInfo.currentProfiles`, `relocationProfiles`); the year adjustments' picker lists the relocation scenario's. A stored negative typed amount reads as none, so the scenario spends its Budget Profile (`readTypedAmounts`). The card and the projection each show a note naming it. The typed amount is optional, so "none" is a real state with a figure behind it. $0 spending would be a figure the household never chose.
- **A year adjustment's amount**: one that names a Budget Profile reads the relocation scenario's totals. A typed amount and a profile's column are both today's dollars, so the FI projection inflates each to its year as it inflates the budget. One naming a deleted Budget Profile reads as no adjustment, so its year spends the budget. So does a stored one typed below $0, which only the save refuses. The card and the projection each show a note naming the year. Its chip shows the profile as not found. The card shows today's dollars throughout. No adjustment ends a loan line.
- **Loan endings**: the FI projection's year-by-year spending drops a loan-linked line the year after its payoff. The analysis card does not end loan lines. Its figures are today's budgets (Monthly Delta, Left Over After Spending) and the FI targets built from them. The projection's FI target also counts the loan lines (CALCULATIONS HH-47).
- **Saved budget overrides**: The relocation run replaces the household's saved budget overrides outright, because they belong to today's budget. Its year adjustments and large purchases are the only overrides in the relocation scenario. The current scenario keeps the saved ones.
- **Large purchases** (`RelocationLargePurchase`): Generic one-time/financed purchases tied to relocation (home, car, furniture). ONE data shape, ONE calculation path:

| Field                | Purpose                                            | Default        |
| -------------------- | -------------------------------------------------- | -------------- |
| `name`               | Display label                                      | required       |
| `purchasePrice`      | Total cost                                         | required       |
| `downPaymentPercent` | Cash portion as decimal (0.20 = 20%)               | 1.0 (all-cash) |
| `loanRate`           | Annual interest rate for financed portion          | —              |
| `loanTermYears`      | Loan duration                                      | —              |
| `ongoingMonthlyCost` | Recurring monthly cost (tax, insurance, HOA, etc.) | 0              |
| `saleProceeds`       | Net from selling existing asset                    | 0              |
| `purchaseYear`       | Calendar year of purchase                          | required       |

**How purchases affect the projection:**

1. **Purchase year**: retirement money (the Retirement-parented balance the FI projection starts from) pays `purchasePrice × downPaymentPercent` (cash outlay) and gets `saleProceeds`. Net impact shown in `largePurchaseImpact`. The FI projection reads one net per year (`purchasePortfolioImpactForYear`). It draws a net outlay from retirement money as a one-time expense. The draw pays its own tax, so a pre-tax draw costs more than the outlay. The projection adds a net gain as a lump sum. Its balances, viable-now and earliest move reflect the cash; its FI target doesn't move. The Large purchases card's figure is the move path's net cash over the working years. The FI projection counts the cash of each purchase from its first year, or the move year, through its last. It names later cash in a note. A purchase dated from the first year up to a later move isn't made at all (`purchasesOfMove`): no cash, loan payments or ongoing costs. A note names each purchase that the chosen move year or the earliest move leaves out.
2. **Loan payments**: Monthly amortization payment added to relocation expenses for `loanTermYears` starting at `purchaseYear`. A financed purchase with no loan term, or a term of 0, counts as paid in full in its year, with a note (`readLargePurchases`).
3. **Ongoing costs**: Added to relocation expenses from `purchaseYear` onward (permanent). In the FI projection's retirement years, loan payments and ongoing costs are one-time expenses on top of the Retirement budget (`purchaseCash`). The first retirement year counts its retired months only. Ongoing costs are typed in today's dollars and grow with inflation from the projection's first year, in working and retirement years alike. Loan payments stay flat.
4. **FI target**: Increased by ongoing costs and by the payments of loans still running in the last purchase year (`steadyStateMonthly`), as CALCULATIONS HH-46 says. The FI projection counts only the purchases the shown move makes, in the target and in the "Monthly Cost from Purchases" and "Annual from Purchases" cards. When no move works, it counts every purchase (HH-47).

### The Projection Engine

`lib/pure/engine/` runs accumulation and retirement in one pass, year by year. Module map and per-year order: `engine/ARCHITECTURE.md`. Public API: `engine/index.ts`.

1. **Accumulation** (today → retirement): contributions routed per account from the contribution specs (or waterfall / percentage), IRS limits (money configured over a limit overflows to a brokerage of its own parent in every year, year 0 and part years included: decision C4), employer match, salary growth with a cap (each person's salary grows at its raise rate and stops at the cap), Roth/Traditional splits, lump sums, brokerage goals.
2. **Retirement** — three withdrawal routing modes:
   - **Bracket filling** (default): Traditional up to a target bracket, then the rest ranked by each year's real cost — Roth basis (free) and brokerage draws inside the 0% LTCG room first, then whichever of Roth growth or brokerage gains is cheaper (NIIT-aware), HSA on the same footing (`withdrawal-cost-ranking.ts`). Once Roth, brokerage and HSA are gone, Traditional above the target. Needs a `rothBracketTarget` and brackets; otherwise waterfall. A brokerage draw takes basis in proportion to the account's balance (average cost, not lot by lot).
   - **Waterfall:** accounts in priority order with per-account and per-tax-type caps. With the Roth bracket overlay on (`roth_bracket_overlay`; off for a new household, on for every row saved before it existed), Traditional draws first, capped at the bracket target, and Roth fills the rest; only the overlay reads the switch, so bracket filling, conversions and RMD smoothing keep reading the target. Taxes in Retirement shows the switch as "Roth Bracket Overlay", saved through `retirement.retirementSettings.upsert`.
   - **Percentage:** fixed shares, each split read as its part of the year's splits (a negative split counts as 0; a year whose splits don't sum to 100% is scaled to it and warned; one with every split at 0% is placed by what each account can give, and warned), with an emptied or capped account's share placed on the others in proportion to their splits. Once the accounts with a share are full or empty, accounts with a 0% share take the rest, in proportion to what each can still give.
   - The withdrawal is grossed up to cover its own tax: federal income tax from the IRS Pub 15-T percentage-method tables with the rest of the standard deduction taken off first, which gives the tax owed, not withholding (with a tax multiplier, which scales the computed tax for future rate changes; 1.0 is current law), Social Security taxation (provisional income), NIIT, early-withdrawal penalties.
   - Everything is in the Retirement budget unless Ledgr names it as separate. A cost sits on top of the budget only when named: IRMAA, lump-sum outflows, an entered Part B or D premium.
   - A Roth conversion rate of 0 turns conversions off. A 0% Roth bracket ceiling means the 0% bracket, for withdrawals and conversions alike. "The largest conversion whose tax the brokerage can pay" includes a conversion that costs $0 of tax, so an empty brokerage still converts the room that costs no tax.
   - In the Social Security claiming sweep, candidates whose final net worth is within $1 of the best count as tied, and the earliest age wins.
   - Spending follows the household's strategy (fixed, Guyton-Klinger and seven others). A spending-sized strategy's figure, less Social Security, is what the gross-up works from. A portfolio-sized one (Constant Percentage, Endowment, Vanguard Dynamic, VPW, and RMD Spending in its RMD years) is the gross withdrawal itself, tax paid out of it and Social Security on top, unless the household's "Social Security comes out of this amount" switch is on. Guardrails judges its rate before the gross-up: (spending − Social Security) ÷ last year-end retirement balance, tax left out.
3. **Tax-aware features** (data in `lib/config/`): RMDs (Uniform Lifetime Table, and the Joint and Last Survivor Table for a spouse on a joint return more than 10 years younger; SECURE 2.0 start ages), QCDs, graduated LTCG, Roth conversions into bracket room (and RMD smoothing), IRMAA and ACA cliffs, the OBBBA senior deduction, inflation-indexed thresholds.

Every setting can change by year ("Changes by year", resolved in `override-resolution.ts`).

**Retirement scope and the plan judge.** Every year row carries two balances from one helper (`scopedBalances`, `balance-utils.ts`): `retirementBalance` — the aggregate minus Portfolio-parented accounts (`computeNonRetirementExclusion`, the same exclusion routing uses) — and `allAccountsBalance` (net-worth views only, lint-guarded). Depletion is retirement money running out. Whether a plan works is decided once, by `assessPlan` (`lib/pure/retirement/plan-outcome.ts`): the first retirement year with material unmet spending (the engine's `unmetNeedMaterial`, floor `shortfallMaterialityFloor`) or with retirement money gone while it or a later year still has spending due (`stillDue`). A strategy can size a year's amount from the balance (`amountFromBalance`). Such a year is due its Retirement budget less Social Security, because its own need comes from the money. When its money is gone and nothing was drawn, the engine sets that due as the row's unmet need (`withYearFunding`). So the plan judge, the Simulation and every year display read one fact. The verdict comes with a reason (`depleted` / `penaltyGap` / `shortfall`). Simulation trials, Coast FIRE, the optimizers, tax optimization, relocation, stress tests and the report all read it. Routing makes the verdict meaningful: bracket filling and percentage mode keep drawing as the list above says (Traditional above the target; an emptied or capped account's share placed on the others), the gross-up funds what routing actually delivers and prices NIIT, and penalty-locked categories are capped at what their tracked accounts can give (`reachableByCategory`). The full contract, and the one rule for simulated vs baseline figures: § Account Categories.

**Tax-year resolution:** every tax-figure consumer (the projection engine, the paycheck calculator, `savings.ts`) resolves its year through one function, `resolveTaxParams()` (`lib/pure/tax/resolve-tax-params.ts`). None keeps its own `WHERE tax_year = …` query. The function picks a year and returns that year's slices in the shapes each engine module reads. `tax_params` is an optional per-year vintage marker, not a value store. The `contribution_limits`, `tax_brackets`, `ltcg_brackets`, `irmaa_brackets` and `fpl_by_household` tables are the only value store. The projection prices each year on its own tax year: the newest stored year at or before it (`yearTaxRates`, `lib/pure/engine/bracket-growth.ts`). `resolveTaxYear` resolves the plan's newest year and each stored year from the as-of year up to it. Each table then grows from its own year to the row's, never backward. A year before every stored year reads the oldest one unchanged. IRS limits follow the same picker (`yearIrsLimits`, `lib/pure/tax/stored-tax-year.ts`) and grow from their own year at the limit growth rate. A dollar row that grows with the limits follows its own limit's path, limit(year) ÷ limit(as-of year) (`rowLimitGrowth`). The pages' year-0 caps read the as-of year's limits through it. The Paycheck and Taxes pages and the What-If tab read the as-of year's tables unless a year is picked (`resolvePaycheckTaxParams`). A year picked on the Paycheck page is a Paycheck and Taxes what-if: Budget, Savings and Household Income read the as-of year. The saved net pay per check reads the request's as-of year. The engine's gap-year paychecks read the plan's as-of year, a selected snapshot's year when there is one. A Retirement Profile can pin its resolved year in `retirement_profiles.tax_params_year`. NULL tracks the latest enacted year, the default for every profile. The pin caps the newest year a row reads. So a profile pinned at or before its as-of year reproduces its numbers when a newer tax year is seeded. The pin is the Projection's alone, as a Paycheck pick is the Paycheck page's. The Projection's year-0 caps grow from the pinned year's limits. The pages' year-0 caps read the as-of year's. The pin is set on Profiles → Retirement, each profile's "Tax law" control (`retirement.retirementProfiles.update`, `taxParamsYear`). `irmaa_brackets` and `fpl_by_household` feed the engine's IRMAA and ACA checks.

### Projection Card

The Retirement page's projection (`components/retirement-projection/`) reads `projection.computeProjection` plus the simulation queries (`use-projection-queries.ts`); the dashboard reads the same cached runs through `usePlanEngineInput`.

- **Per-person view:** Joint / per-person toggle scales the chart, table and hero figures by each person's share of the contribution specs.
- **"How contributions are projected":** per-account specs with employer match inline (`+m`, hover for the breakdown).
- **Withdrawal routing** panel: bracket filling / waterfall / percentage, with the order and tax-preference editors shown only where they apply.
- **Tooltips:** every balance cell breaks down by tax bucket, source and match; In/Out breaks retirement draws into Traditional / Roth / brokerage / HSA / tax.

Shared helpers: `getAccountTypeConfig()`, `aggregateContributionsByCategory()` and `buildContributionDisplaySpecs()` (`lib/pure/contributions/`).

### Tooltip System

Tooltip rendering for the projection card is data-driven and lives in
`src/components/retirement-projection/tooltip-renderer.tsx`. Call sites build a
`TooltipData` object (discriminated union: `kind: 'money' | 'info'`) and pass
it to `renderTooltip()`. The renderer decides _how_ to render — never _what_
data to show. Section order is fixed; every section is `{d.field && <render>}`.

Helper modules (`bucket-slots.ts`, `projection-columns.ts`, `use-projection-derived.ts`, `types.ts`) hold the
data-driven lookups (`bucketSlotMap`, `colKeyParts`, `itemTaxType`, etc.).
Keep the field-by-field contract in the file header comment of
`tooltip-renderer.tsx` — not here.

---

## Milestones

One judging path for financial rules: `evaluateMilestones(input)` (`lib/pure/advice/milestones/milestones.ts`) reads a `MilestoneInput` built by `buildMilestoneInput()` (`lib/pure/advice/milestones/input.ts`) from what the app already computes, and returns one `MilestoneResult` per milestone (status `reached` / `onTrack` / `behind` / `unknown`, headline, reached year, expected year, next step). Consumers never judge a rule themselves:

- **Milestones page** (`/milestones`) — everything, by group, plus the FOO ladder, the timeline and "next up".
- **Financial Checkup** (dashboard) — the `CHECKUP_MILESTONES` subset as traffic lights (its savings-rate row is the household's switchable display rate).
- **Retirement card** — Fidelity readiness uses the same checkpoint table and `incomeMultipleTarget()`.

Inputs: year-level history from `milestones.computeInputs` (via `buildYearEndHistory()`), the profile-aware contribution / savings / mortgage summaries, linked holdings (Bogleheads rows), and the dashboard projection (`useDashboardProjection()` — the same engine input as the Retirement card, so one cache entry). Reached dates use finalized years (and the current year for balances); expected dates scan the projection with today's cash held flat, growing today's-dollar targets (FI number, "today's dollars" goals) with inflation since the projection is nominal. The household's own goals and checklist live in `app_settings` (`milestone_custom_goals`, `milestone_checklist`), validated on write by the generic settings upsert. Where two sources disagree, the household picks one and every surface follows it: `milestone_checkpoint_source` (Money Guy liquid-investment checkpoints vs Fidelity retirement-savings checkpoints) drives the Milestones page and the Retirement card's Readiness; `milestone_savings_target_source` picks Money Guy's 25% (Retirement + Portfolio) or r/personalfinance's 15% (Retirement only) for the savings-rate milestone (FOO steps stay Money Guy's). r/personalfinance also adds mega backdoor Roth room (IRS total-additions limit `401k_total_additions_limit`, config `irsLimitKeys.totalAdditions`), near-term brokerage goals, and per-fund expense ratios. FOO step 6 counts every account in the Retirement parent category (employee money against each IRS limit), and is also met by a Retirement-only savings rate of 25% (judged to whole percents) — that rate counts the employer match below the household's high-income threshold and leaves it out above it, like the 25% savings-rate milestone; step 5 is the config's `fooStep: 5` types (IRA, HSA).

## Target mix (Benchmarks)

The **target mix** is the active Retirement Profile's glide path: the one mix by age the Simulation runs on (a built-in, or the profile's own Custom rows). Benchmarks shows it read-only and follows the active profile. The Retirement profile on the Profiles page picks it and edits Custom's mix. Settings edits a system glide path. `loadHoldingsOverview` interpolates it at the primary person's age and names it (`targetGlidePath`: key, label and `mixIssue`). A glide path that can't be used (no rows, an age off 100%, a removed asset class) gives no target, and the card says so. Benchmarks' mix vs target, Milestones' rebalancing and the cash-drag finding all read that target. Allocation counts only SimpleFIN accounts linked to a Ledgr account; unlinked ones are listed as left out. "What it costs" keeps the two kinds of cost apart (`COST_KINDS` in `lib/config/performance-help.ts`): **fund costs** — value × expense ratio (`blendedCost`), a rate on today's balance, already inside fund prices and so inside Performance gains — and **account fees**, the Performance Fees column per year (`accountFeesForYears`); the headline adds a year of each (`allInYearlyCost`), never folding one into the other. Next to "What it costs", a stacked chart shows that glide path by age (asset-class colors from their fund categories). A dashed line shows the stock share of Vanguard's standard target-date funds (published Balanced) for the same plan's retirement age. There is no line when the glide path is published Balanced, because the bands already show it.

## Household annual income and tax

This year's income figures come from one model: `computeAnnualEarnings()` (`lib/pure/household/household-income.ts`), built from each person's paycheck result. It holds three figures:

- **Salary, the resolved bonus and other cash pay.** The bonus is the set one if one is set for this year, else the formula.
- **Pre-tax money:** pre-tax payroll contributions on regular checks, plus pre-tax deductions. Accounts set to `fromBonus` add their bonus-check contributions (`annualContributionWithBonus`'s rule).
- **FICA wages:** gross less Section 125 deductions and payroll contributions to an account type with `payrollFicaExempt` (HSA), within its yearly cap. The cap is the IRS limit less employer money (`payrollFicaExemptCap`), at the age at Dec 31 from `ficaCapContext`. A row the cap pass capped is exempt in full: its money is already within that limit. Only pre-tax rows count.

A job counts only the checks it pays inside the year. The current job counts from its start date: no check before it (`periodsBeforeStart`), and a bonus dated before the start isn't its. A job that ended this year counts from its own Salary Profile entry through its end date. The paycheck summary sums a person's jobs, and `jobPaycheckSetup` builds each one's paycheck the same way. A person whose year starts with the current job, with no earlier job counted, gets `yearPayNote`: the Taxes page says pay before the start isn't counted.

The IRS-limit caps size this tax year's checks at every job held in it (`capForRequest`). A save is refused when it is over in that year, or in a year at the jobs held now (`capForSaveCheck`). The paycheck router returns the model per person and as `householdIncome`; the annual tax, the Income card, Living Costs and MAGI all read it. A job's bonus can go to extra spending instead of the budget (Salary Profile entry `bonusDestination`). Living Costs then shows its take-home (`bonusSpendingNet`) as its own bar.

`calculateHouseholdTax()` figures the year's liability for this year's tax-return filing status. It has four parts:

- Federal tax on the combined income, with one standard deduction.
- Social Security per person on FICA wages, capped at the wage base.
- Medicare per person.
- The 0.9% Additional Medicare Tax on the household's combined Medicare wages above the filing status's **liability** threshold (`fica_medicare_surtax_liability_<status>`).

**This year's filing status** (`lib/pure/tax/filing-status.ts`) is the household setting `tax_filing_status`, else the active Retirement Profile's. A W-4 never stands in. `thisYearFilingStatus` (`server/services/tax/filing-status.ts`) resolves it; the IRS-limit caps, the Roth IRA phase-out and the engine's year-0 caps share it. Retirement years read the profile's status, or this year's when the profile is set to Auto (`filing_status` null). With nothing known the status is Single, and a recommendation asks.

Employers withhold the Additional Medicare Tax per employee above a separate **withholding** threshold (`fica_medicare_surtax_threshold`, IRC 3102(f)). That row belongs to paycheck withholding only. The household tax reads it just to say how withheld and owed differ (Form 8959). Both are seeded reference rows, admin-editable. The NIIT thresholds stay in engine config: they're statutory, not indexed, and only the retirement engine reads them. Don't "fix" one toward the other.

The effective rate is federal ÷ wage AGI, the tax-return definition; FICA is its own line. Actual-YTD withholding is summed from the year schedule (`withheldThroughPeriod`). The schedule charges full Social Security until the wage base, and Additional Medicare once this employer's Medicare wages pass the withholding threshold. The per-check figure is the year's Social Security averaged over the job's checks this year. A bonus check is withheld at the supplemental rate on its federal taxable wages (gross less the pre-tax money it takes).

The model also holds the year's income tax withheld (`federalWithheld`), on the same checks as the wages. `householdReturnTax` compares it with the tax owed. A gap of $1,000 or more adds a note to the tax's `warnings` (`withholdingShortfallNote`), which the Taxes page and the chat show.

Roth IRA MAGI (`buildRothIraView`, `lib/pure/contributions/roth-ira.ts`) = wage AGI (already less HSA money paid outside payroll, an above-the-line deduction that `calculateHouseholdTax` takes off each earner's wages) + taxable investment income (`lib/pure/investments/investment-income.ts`: dividends and interest in taxable account types, this year so far plus last year's rest-of-year per feed, annualized where a feed's history is shorter; a tax year that hasn't started uses this year's estimate). Roth conversions are left out of both sides; the traditional IRA deduction isn't modelled. The verdict needs a safety margin below the phase-out start (default the range width, `roth_ira_direct_margin` setting). The detail lives on the Taxes page (Planning → Taxes: `TaxBreakdown` + `RothIraSection`); the dashboard's Household Income card stays light — two tax lines and one Roth IRA line (`RothIraLine`) linking there.

## Holding history

`holding_periods` / `holding_period_weights` store only **entered** (and, later, inferred) periods — funds and their weights (share of the account, not share counts) per account over dates. **Per part:** an account held in parts, each with its own owner and feed, is handled per part. Its parts are never pooled into one figure. An account whose counted feeds are linked to parts (`simplefin_accounts.linked_sub_key` — e.g. a joint IRA with one feed per person and tax type) keeps one history per part (`holding_periods.sub_key` = `snapshotAccountKey`; `accountSplits` decides, sticky while part periods exist; part and whole-account feeds at once is a conflict shown to the household). Every other account — a 401(k) whose parts share one whole-account feed — keeps one whole-account history (`sub_key` null). A split account's parts are every part it has had in any snapshot plus its feeds' parts (`loadAccountPartHistory`); a stored period with no holder is orphaned (shown to move or delete, never counted). **Observed** periods are derived on read from `holding_observations`: `holdingsByAccountDay` groups each account's holdings by day, carrying each feed's latest holdings forward so an account fed by several feeds that report on different days reads as one holding; `deriveObservedPeriods` starts a new period when the set of funds changes or the data skips more than `HOLDING_PERIODS.observedMaxGapTradingDays` trading days, and leaves the last one open only while the feed still reports. Priority where they overlap: observed → entered → inferred (`periodOn`). The matched-mix benchmark (`lib/pure/contributions/matched-mix.ts`) prices weights with one index fund per composition bucket (`BUCKET_INDEX_PROXIES`): in the observed window the actual (drifting) weights on each month's first observed day, for entered periods their fixed weights (rebalanced monthly); accounts weighted by beginning-of-year balance; a split account's month is built per part (its observed month, else its entered period) and the parts combined by their snapshot shares (`partSharesOn`: latest snapshot on or before the month, the earliest before the first; a part not in it = 0) — when every part with money was observed that month, that is the account's pooled daily mix; a month counts only when every account is covered and the priced share reaches `HOLDINGS_MIN_COVERAGE`. The monthly level runs through the same `simulateIndex` as every benchmark (`matchedMixRun`).

## Recommendations

`/recommendations` (and the Checkup's "N recommendations →" link) lists what to do next, ranked. `lib/pure/advice/recommendations.ts` gathers from results other engines already judged — each source is an adapter that only maps fields (`recommendationsFromMilestones`: Behind or alerting milestones with a next step, areas from `lib/config/recommendations.ts`). Urgency is the source's own (alert → now, behind → soon); dollars are the milestone's `impact`, set where the gap is computed. `rankRecommendations` orders by urgency, then yearly dollars, then configured order; one-time and yearly amounts are never compared. Both the page and the Checkup read `useRecommendations()`, which uses `useMilestones()` — its holdings and brokerage-goal rows are permission-gated inside the hook, so every caller judges the same set. Investment items are adapters too: Roth IRA and pro-rata (`recommendations-roth.ts` over `buildRothIraView`, date windows in config), cash drag and HSA cash (`recommendations-cash.ts` over `lib/pure/accounts/cash-positions.ts`), tax-loss harvesting and cheaper equivalent funds (`recommendations-funds.ts` over `lib/pure/investments/fund-findings.ts`); `useInvestingFindings()` gathers the investing inputs behind the portfolio permission.

## Savings Page Architecture

The Savings page has three sections, each tracking a different savings strategy:

### 1. Emergency Fund (Cash)

Months of essential expenses covered. Uses `efund` calculator with budget tier selection. With $0 essential expenses the fund has no target: months covered and the amount still needed are absent (`null`). Every screen then asks the user to set essential expenses, never "Fully funded" (decision H6).

One fund at most is the emergency fund. A fund card's menu sets it, through `savings.savingsGoals.setEmergencyFund`, and the Emergency Fund Detail card makes it an ordinary fund again (`clearEmergencyFund`). No other save writes the mark. Setting a fund clears the mark from the one that had it and makes the new one a Fixed Goal. Only an active, top-level fund with no goals inside it can be set (`emergencyFundRefusal`). While a fund is the emergency fund, a save that puts a goal inside it, or it inside another fund, is refused. Every reader loads the funds through `loadSavingsFunds`, so stored data with several marked funds reads the same one everywhere. With none marked, the emergency fund is absent (`null`).

A self-loan is money lent out of the fund. The fund's recorded balance already lacks it, so the true balance is the recorded balance. The "with repay" balance adds the outstanding self-loans. Progress, the amount still needed and the goal list read the "with repay" balance. The Total Saved card counts the fund at that balance too, so a self-loan counts once. Its Sinking Funds line is Total Saved minus the "with repay" balance.

### 2. Sinking Funds (Cash)

Monthly-contribution goals for near-term purchases. Managed via `savings` calculator with planned transactions and allocation overrides.

### 3. Long-Term Goals (Brokerage)

Yearly brokerage-funded goals (e.g., new car in 2030). Unlike sinking funds held in cash, these are invested and subject to capital gains tax on the gains portion.

**Engine-integrated:** long-term goals and planned withdrawals are drawn inside the engine's years, working or retired, not by a separate calculator, so:

- these draws come only from **Portfolio** brokerages, never from Retirement money (holistic rule);
- cost basis is tracked **per brokerage account** (`brokerage-basis.ts`): it starts at the account's entered cost basis, a stock plan's raised to market value at purchase (§ ESPP Accounting, rule 9); money the projection adds (contributions, match, overflow, reinvested RMD and Social Security money, lump sums) adds basis 1:1, growth doesn't, and draws take basis in proportion (average cost). A lump sum is cash in: its basis equals its amount. A lump sum into a Roth part adds no tracked Roth basis. A rollover is not a contribution (§ ESPP Accounting), and its own basis can't be entered yet (decision H6);
- tax is on the gain only, at the brokerage distribution rate. A goal's target is after tax, so its draw is the target ÷ (1 − gain share × rate), and the tax leaves the brokerage with it.

```
brokerage_goals → engine input (brokerageGoals)
  → each year draws its planned withdrawals, then its goals by priority (Portfolio brokerages)
  → brokerageGoalWithdrawals per year
  → brokerage-goals calculator (view enricher) → per-goal status
```

**Schema:** `brokerage_goals` (name, target amount, year, priority, active, notes). Basis lives on `performance_accounts.cost_basis`.

**UI:** `app/(dashboard)/brokerage/brokerage-goals.tsx` (cards + summary figures).

---

## Profiles and Plans

The header shows the active Salary, Contribution, Budget and Retirement
profile and the view mode; every page uses exactly those. The rules are in
§ Rules and mechanics and § Profile Resolution below.

What each kind holds:

- **Salary Profile** — one complete entry per job: salary, bonus terms, where
  the bonus goes (`bonusDestination`), pay schedule, W-4 elections,
  extra-paycheck routing, other pay (see
  `resolveCompensation`/`mergeSalaryProfileJobFields` in
  `lib/pure/household/compensation.ts` and § The Salary Profile layer). Pay
  and elections are one axis. A job's employer name is fixed once created.
- **Contribution Profile** — contribution account values/methods/match,
  whether each payroll account is also taken from bonus checks (`fromBonus`),
  and deduction amounts. It never touches `jobs`.
- **Budget Profile** — budget items per column (spending level); savings
  goal allocations (%/$) are a facet of it (`savings_goal_profile_allocations`
  is keyed to `budget_profile_id`), not a fifth kind. Annual expenses are the
  active column × 12. A profile with month weights (`column_months`, an
  explicit blend) instead adds each column's monthly total × its months, and
  the active column doesn't apply.
- **Retirement Profile** — retirement assumptions (ages, inflation, strategy).

### Rules and mechanics

**An unreadable profile is not copied.** Copying a Salary or Contribution Profile that Ledgr can't read is refused, and the message names the profile. A Contribution Profile field that is only partly unreadable reads as unset (the account's own setting applies), with a note that names it.

**Each profile is its own world.** Salary, Contribution, Budget and
Retirement profiles are independent of each other and of every other profile
of the same kind. There is no default, "Main" or "Live" profile and no
baseline to diff against — only the **active** profile of each kind
(`app_settings.active_salary_profile_id` / `active_contrib_profile_id` /
`active_retirement_profile_id`, `budget_profiles.is_active`). Every page shows
the active profiles, and an edit to a profile field saves to the profile it
belongs to. A partial unique index (`budget_profiles_one_active_idx`) holds
at most one budget profile active. Tag 0039's converter marks the others
inactive first, on upgrade and on restore, and keeps the lowest id. It
reads true, 1, "1" and "true" as active, and stores the kept flag as true. Two
budget profiles stored as active still read as the lowest id
(`pickActiveBudgetProfile`). The budget page's profile list names them in a
note, and reading writes nothing.

**The first Retirement profile** is "Current Retirement", made once by
`adoptFirstRetirementProfile` (`server/services/profiles/first-retirement-profile.ts`) from
the household's first saved retirement settings: on the first
`retirementSettings.upsert` with no profile, on `completeOnboarding`, and by
the demo seed. It takes every settings row with no profile. Each such row's person gets a
per-person row from the values the caller gives. A first save gives the saver's ages, raise rate
and any Social Security amount sent, and refuses without the ages. With no amount sent, their
Social Security starts "Not set". It adds everyone
without one the way `people.create` adds a person (one helper), so each
person has both rows, and makes the profile active, in one transaction
under the first-profile lock (which `people.create` takes too). An install that already has a
profile is never touched. An install upgraded with settings rows and no profile gets
"Current Retirement" once, from tag 0027's SQL. A restored backup like it gets it from the restore step
(`backup-transforms.ts`). Each person's lowest-id settings row joins the profile. Each person
gets a per-person row holding the values the engine read. For a person with no settings row of
their own, that row holds the household row's values. Unlike the save path, it gives that person
no settings row. So every projection reads a profile.

**A Plan is a named set of profiles** — one of each kind, nothing else
(`scenarios`: `name`, `description`, four profile FKs, `ON DELETE set null`).
It holds no values of its own. **Applying** a Plan (`settings.scenarios.activate`
→ `applyPlan`) writes its profiles as the active ones, in one transaction,
after checking the permission each kind's own "make active" needs (budget →
`budget`, contribution/salary → `contributionProfile`, retirement → admin) —
a refusal never half-applies. Applying is household-wide: sync, snapshots and
every page then use that set.

- **Which Plan is in use is derived, never stored**: the Plan whose profiles
  equal the active ones (`planMatchesActive`). Change any one active profile
  and the header shows "None (unsaved mix)" — trying a mix is a normal,
  unsaved state. `app_settings.last_applied_plan_id` is kept only so the header
  can offer "Update ‹Plan›" or "Save as new Plan".
- **Every saved grouping of profiles is a Plan.** No other feature stores its
  own combination of profiles for comparison (§ Profile Resolution: Budget
  columns have none).
- A new Plan names all four kinds (create/update require them). A stored null
  slot leaves that kind's active profile alone when applied.
- Plan names are unique (`CONFLICT` on create/rename).
- Deleting a profile any Plan uses is **refused** for all four kinds
  (`assertNoPlanUses`, message from `planInUseMessage`), because the FK is
  `set null` and would otherwise silently empty that slot of the Plan.
- Deleting a Contribution or Salary Profile that a Changes by year row switches
  to is **refused** too, naming the years (`assertNoYearUses`). Those columns
  are also `set null`.
- Never add a value to a Plan — make a profile.

**What-If** (Profiles page tab) is the only unsaved sandbox: its pickers and
edits are local state and never write the active profiles. To keep a What-If
result, save its edits as profiles (and those profiles as a Plan).

**The chat's plan what-if** (`projection.readings.getPlanWhatIf`, tool `what_if`)
moves one lever of the saved plan (`what-if-levers.ts`). Retirement moves some
whole years sooner or later, or the Retirement budget moves by a monthly amount.
It runs through `planRuns` with the lever as `buildEnginePayload`'s what-if
options (`payloadOptionsOf`), at fixed returns only. Its engine input has its
own cache key, so no page reads it, and it starts no Simulation. A retire-age
move reads only people with a job in the plan, and refuses one already retired.

**View Mode** = global toggle: "Projected", "Year-end estimate", "Year to date".
A card that can't honor it says so instead of silently showing another mode.
On Contributions, Projected and Year-end estimate are both this tax year's money.
Projected is the elections alone, as the cap pass counts this year's money.
A job's row puts in its money on the checks its job pays this year, and a row with no job stays whole.
Year-end estimate is the actual year-to-date money, plus the elections on the checks still to come.
With no actuals, the two show the same figures.

### Lever Order

The three profile-driven "levers" depend on each other in one direction, and
page and UI order follows it: **Contributions → Budget → Savings**.
Contribution elections (+ salary) set take-home pay; the Budget spends it and
leaves a monthly surplus or deficit; Savings allocations spend what the
Budget leaves. An earlier lever changes every later one's numbers, never the
reverse. So the Profiles page's tabs run Salary, Contributions, Savings (the
Budget has its own page between them in the chain), then Retirement and
What-If, which consume the rest.

### Profile Resolution

Which profile a page shows (see `useEffectiveProfileId`): **the page's own
local selection → the active profile.** Local selections exist only where a
page edits or previews a profile without making it active: a profile
manager's "which one am I editing" row and the What-If sandbox. A Plan is not
a tier — applying it changes the active profiles.

Budget columns have **no profiles of their own**: every column uses the
same (Contribution, Salary) pair — the page's local selection → the active
one. `budget.computeActiveSummary` takes a `selection` of the page's
Contribution/Salary picks (absent = the active one), with no column tier,
resolved by `resolveProfileSelection` (`server/services/profile-selection.ts`);
callers with no page context pick none. A linked item's dollars are computed once
(`resolveLinkedBudgetItemAmounts(db, items, n, pair)`) and repeated across
columns. Never add a per-column profile — a different set of profiles is a
different Plan.

A request that names no profile runs on the active one, resolved in one place
per kind: `fetchContributionProfile` (`server/services/contributions/profile.ts`)
and `loadEffectiveSalaryProfile`, each reading the active id through
`activeProfileId` (`server/data/active-profile.ts`), which refuses a stored id that
isn't a whole number. None of them is ever "no profile" while one is active.

**`null` means two different things and must not be conflated:**

- In a **Plan slot**, `null` means "names no profile —
  fall through". Never rewrite these to a concrete id.
- On the **active setting**, `null` means none chosen. A saved id that names
  no row (a restore, a hand edit) or isn't an id reads as none chosen and is
  named; nothing writes another id ([FALLBACKS](FALLBACKS.md), the Missing
  active profile row). The delete guards refuse to remove the active or last remaining
  profile of either kind.

A local selection pointing at a since-deleted profile falls through to the
active one rather than erroring.

---

## Data-Driven Architecture

The rules are RULES.md § Data-Driven Architecture.

### Key Files

| File                                                | Role                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/lib/config/account-types.ts`                   | `ACCOUNT_TYPE_CONFIG`, `AccountCategory` (its keys) + every derived helper and predicate         |
| `src/lib/pure/accounts/account-balance.ts`          | Balance-structure helpers (Traditional, Roth, basis)                                             |
| `src/lib/config/display-labels/`                    | Label maps by area; `index.ts` re-exports the shared maps; a page imports its own tips' file     |
| `src/lib/config/account-types.types.ts`             | `AccountTypeConfig` (the entry shape), `AccountBalance` union                                    |
| `src/lib/constants.ts`                              | App-wide defaults and thresholds                                                                 |
| `src/lib/config/filing-status.ts`                   | Return and W-4 filing statuses (types, order) and the per-status rules table; no Zod             |
| `src/lib/config/filing-status.schema.ts`            | The two filing-status Zod schemas, apart so client bundles skip Zod                              |
| `src/lib/config/age-rules.ts`                       | `AGE_RULES`: each age rule and how it is measured (tests go through `lib/pure/household/age.ts`) |
| `src/lib/config/magi-definitions.ts`                | `MAGI_DEFINITIONS`: what each rule's MAGI counts of Social Security                              |
| `src/lib/config/permissions.ts`                     | `PERMISSIONS` and `Permission`, shared by the server and the client                              |
| `src/lib/config/budget-apps.ts`                     | `BUDGET_API_SERVICE_VALUES`, `BUDGET_SERVICES` labels, `isBudgetApiService`; no Zod              |
| `src/lib/budget-api/providers.ts`                   | `BUDGET_PROVIDERS`: one entry per budget service, with its client                                |
| `src/lib/pure/tax/year-income.ts`                   | `YearIncome` (one year's income by stream) and `yearMagi`                                        |
| `src/lib/pure/contributions/contribution-amount.ts` | A contribution's yearly dollars, `Fraction` and `EmployerMatch`                                  |
| `src/server/data/request-scope.ts`                  | `RequestScope`: a procedure call's db, instant and household day                                 |
| `src/lib/pure/simulation/dollars.ts`                | The Simulation's outcomes in a view's dollars (today's or nominal)                               |
| `src/lib/config/eligibility-reason.ts`              | `EligibilityReason`: what decided a withdrawal's eligibility, with its age, year or basis        |
| `src/lib/config/eligibility-labels.ts`              | `describeEligibility`: the one wording of an `EligibilityReason`, formatted in the browser       |
| `src/lib/db/backup/version-tables.ts`               | Each versioned table and its scope (household, logins, installation); the restore lists follow   |

The rest of `src/lib/config/` holds the other data tables (tax, RMD, IRMAA, ACA, NIIT, Social Security, milestones, recommendations, withdrawal strategies, …) — one module per subject.

### Fixing a violation: read a behavior field

When you find a category check (`=== '401k'`, `isHsaCategory(cat)`,
`parentCategory === 'Portfolio'`, etc.), ask what the code needs to know
about the account, and read the config field that says it (RULES.md
§ Data-Driven Architecture, rule 10):

1. If a field and its helper exist (`getLimitGroup` reads `irsLimitGroup`,
   `isOverflowTarget`, `tracksCostBasis`), call the helper. Don't reach into
   `ACCOUNT_TYPE_CONFIG[cat].field` from the call site.
2. If not, add a field to `AccountTypeConfig` named for the behavior (as
   `earlyAccessRule` and `qcdEligible` are), set it on every entry, and add
   its helper in `src/lib/config/account-types.ts` with a one-line doc
   comment naming the field.
3. Update every call site to use it.

Never add a predicate that names an account type (`isHsaCategory`,
`isIraCategory`): a new type with the same behavior would have to be added
to it by hand. Inside the engine, dispatching on `balanceStructure`
(`roth_traditional`, `single_bucket`, `basis_tracking`) is allowed, since
that is the shape of the balance, not its identity; outside the engine, use
the helper (`tracksCostBasis`).

### Contribution Stubs

When a contribution account is created linked to a performance account, inactive stubs are auto-created for all `supportedTaxTreatments` defined in the config. This ensures the UI always shows the full account structure. Components show inactive stubs as dimmed rows.

---

## Engine Modularity

> **Each engine concern lives in its own module.** The projection engine (`lib/pure/engine/`) is a set of focused modules plus the `projection-year-handlers/` package (per-year setup, accumulation and decumulation steps). Never add logic inline in the orchestrator — extract it into a module with a clear interface.

The orchestrator (`projection.ts`) calls modules in an explicit pipeline order; each module is a pure function with typed inputs and outputs. **The module map — what each one does and how they depend on each other — lives in `src/lib/pure/engine/ARCHITECTURE.md`.** Keep it current when adding or removing a module.

### Rules

1. **No new logic in the orchestrator.** `projection.ts` calls modules — it doesn't implement financial logic itself. New features (e.g., a new tax-aware optimization) get their own module.
2. **Explicit pipeline order.** The per-year order is defined in the year handlers and listed in `engine/ARCHITECTURE.md` § One year. Changes to it must be intentional and update that list.
3. **Module interfaces are contracts.** Each module declares its input type. Callers pass data through the interface — they don't reach into module internals or share mutable state.
4. **Override resolution is centralized.** All per-year sticky-forward config resolution goes through `override-resolution.ts`. No module implements its own override logic.
5. **Balance operations use utilities.** Clone, deduct, grow, and track operations use `balance-utils.ts`, `balance-deduction.ts`, and `individual-accounts/`. Never inline balance math in the orchestrator or other modules.

### Public API

`engine/index.ts` is the only entry point for values, and the file is the live list. It exports:

- `calculateProjection()`.
- The tax helpers `estimateEffectiveTaxRate()`, `incomeCapForMarginalRate()` and `computeTaxableSS()`.
- `walkDiscretionaryDraw()`: the draw beyond Traditional, by marginal cost.
- `gapUnmetNeedMaterial()`: whether a gap year's unmet need is a shortfall, at or over its floor.
- The year facts other areas read: `firstSpendingYear`, `spendingYears`, `isWorkingYear`, `retiredShareOfYear`, `workingYearsOf`, `planYearSaving`, `moneyGone` and `stillDue`.
- The opening state and settings readers: `openingParts`, `syntheticOpeningParts`, `specOwners`, `conversionOff`, `contributionGrowth`, `resolveDecumulationConfig`, `budgetShareLeft` and `retirementSpendingGrowth`.

Code outside the engine names the engine's types, and the Zod schemas for its stored inputs, through `engine/types/index.ts`. Everything else is internal to `engine/`.

---

## The Holistic Rule in practice

The rule is RULES.md § The Holistic Rule.

### Historical as Single Source of Truth

> All year-level financial data flows through `buildYearEndHistory()`. Finalized years read from `net_worth_annual`. The current year is built from live snapshot/performance/settings data. No procedure should independently query snapshot, cash, mortgage, or salary data for year-level computations — read from `YearEndRow` instead.

**Data flow:**

```
Portfolio Snapshots + Performance Data + Settings
        ↓ (finalization writes to net_worth_annual)
    net_worth_annual (finalized years — authoritative)
        ↓
    buildYearEndHistory() (adds current year from live data)
        ↓
    ALL year-level reads: Trends, Historical, Dashboard, Comparisons
```

**Exceptions** (must be documented and justified):

- `computeComparison` reads the snapshot nearest each date. Every other balance comes from the last year-end by that date, or from today (`balancesAsOf`). With a budget app, a past date's linked balances are worked back to the snapshot's day from the stored transactions (`linkedBalancesOn`). Cash and every debt must be known that day, else all of them stay at the year-end. So a debt paid from cash counts once
- Retirement projection engine uses live data for forward projections
- Contribution router uses live payroll data (not year-level)
- Performance router is the source/editor — it writes to the tables that `buildYearEndHistory` reads
- Compare Years' Investments section reads `computePerformanceSummary`, because its figures must be the Performance page's
- Historical and its Compare Years page alone add the year that just ended while it isn't closed (`withYearJustEnded`). That row has the year's account rows and `loadYearCloseFigures`, as the close does. No other page reads it

**Compare Years** (`/historical/compare`) puts two of Historical's years side by side, one card per section. `yearCompareReading` (`server/services/readings/year-compare/`) builds each section in its own file. The page prints itself: its Print button opens the browser's print dialog, and `print:` classes hide the controls. So the screen and the printout have one source.

- **Net Worth** shows each year end and what moved it since the year end before: saving, gains, debt paid down, home value and everything else. "Everything else" is the rest, so the parts add up to the change (`yearDrivers`). A year with no record of the year before has no change
- The mortgage balance is Historical's own figure. Its row says when every balance comes from the loan schedule. Otherwise a line under the table names each year's source, because a new source reads as debt paid down. Interest is the mortgage schedule's only (`mortgageYear`)
- **Investments** shows each year for all accounts, and then for each account, from the Performance page's own summary. A line under the table says why a figure there differs from Net Worth's
- **Contributions** splits Performance's money in into the household's and the employer's, for all accounts and for each account with employer money (`contributionRows`). Below that is each person's IRS limit for a year, from the limits stored for that very year, and the room left (`limitYear`). A year with no stored limits shows neither. The room is missing when an account has no owner or has more employer money than its total. It is also missing when the year's total differs from its accounts. A line says why. A year in which the person had no account of that kind has a dash. This year's room has a dash and a link to the Contributions page. An HSA has no limit here, because no year stores its coverage
- **Pay** shows each person's salary and bonus as Historical has them, and the household's take-home estimate. A closed year has only the estimate its close recorded (`readCloseTakeHome`). No past paycheck is worked out again. The year in progress has a dash and a link to the Dashboard (`see`). Its estimate needs the whole paycheck summary, which is 16 more statements on a first load. When an estimate is incomplete, it has a note and no change (`takeHomeRow`). A year in which a person has no job and no recorded pay shows as not recorded, where Historical holds $0. A person with no pay in either year isn't listed
- **Taxes** shows each year's gross income, AGI, taxes paid and effective tax rate as Historical has them. An AGI of $0 means none was entered, so it shows as not recorded. Below them are each year end's balances by tax type, from the row's own split (`taxRows`). A year with no split shows none. Ledgr doesn't track tax forms, so the card names none
- **Savings Rate** shows each year's money into investment accounts over its gross pay (`contributionRate`), the figure Net Worth calls Portfolio Contribution Rate. A year with no contribution total has none
- **Spending and Budget** has its own query, `getYearCompareSpending`. A year Ledgr hasn't synced is read from the budget app and never stored (`olderTransactions`). That read can be slow or fail, so it holds up no other card. Print waits for it. Both years count the same whole months, through the last synced one (`spendWindow`). Budgeted amounts come from the app's month records, one request per month compared (`monthBudgets`). Only the page asks for them (`withBudget`), so a chat can't use up the app's request limit
- **Retirement Outlook** shows each year's FI target and progress. A past year has only the target its close recorded, never today's (`fiRows`). This calendar year's is today's, even once closed. The year-end balances date the milestones they can show (`BALANCE_MILESTONES`). The Milestones page's record dates the others (`milestonesReached`). "Investments save harder than you" is left out, because its recorded year can be late (HH-42's Gaps). FI counts only by the day it was seen, because its past years can be judged on today's target. The plan's verdict for a closed year is the one in `year_close_records`. A year without one says so. Nothing here runs a projection
- **Looking Ahead to January 1** compares this calendar year with the next, whichever years are picked. So it sits beside `sections`, as `ahead`, and the chat doesn't send it. Its limits are the ones the caps read (`readYearsIrsLimits`). A line says a year's limits are estimated when it has none stored, or has copied ones nobody confirmed (`isUnconfirmedCopy`). An install with no stored limits has no card. The starting balances show once this year is closed. Until then, a line names the year to close (`startingBalances`)

### Shared State Sources

| Data                               | Source                                                                        | Key                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Year-level financial data          | `buildYearEndHistory()`                                                       | `YearEndRow` from `net_worth_annual` + live current year                                                                                                                                                                                                                                                                    |
| Tax location breakdown             | `YearEndRow.portfolioByTaxLocation`                                           | JSONB on `net_worth_annual` (finalized) / snapshot (current)                                                                                                                                                                                                                                                                |
| Budget column                      | `app_settings`                                                                | `budget_active_column`                                                                                                                                                                                                                                                                                                      |
| Annual expenses                    | `getAnnualExpensesFromBudget()` (DB) over `computeBudgetAnnualTotal()` (pure) | Uses `budget_active_column`                                                                                                                                                                                                                                                                                                 |
| Retirement budget                  | `resolveRetirementBudget()`                                                   | The viewed Retirement Profile's `retirement_budget_profile_id`, `retirement_budget_column` and `retirement_budget_amount` (`lib/pure/budget/retirement-budget.ts`); a request carries none                                                                                                                                  |
| Total compensation (profile-aware) | `resolveCompensation()`                                                       | `lib/pure/household/compensation.ts` — the single place salary+bonus is computed under a Salary Profile entry                                                                                                                                                                                                               |
| Salary override merge              | `applyActiveSalary()`                                                         | Final `active ?? raw` merge of the What-If sandbox salary onto an already-resolved raw salary                                                                                                                                                                                                                               |
| Salary override map                | `loadEffectiveSalaryProfile()`                                                | The active (or requested) Salary Profile's entries                                                                                                                                                                                                                                                                          |
| Portfolio balances (today)         | `getLatestSnapshot()`                                                         | Latest `portfolio_snapshots` row: today's balances only; a year-level figure reads `YearEndRow` (§ Historical as Single Source of Truth)                                                                                                                                                                                    |
| Contribution accounts              | `buildContribAccounts()`                                                      | `contribution_accounts` table                                                                                                                                                                                                                                                                                               |
| Employer match                     | `computeGroupedEmployerMatch()`                                               | Combines Roth/Traditional splits of one account before applying the match cap once; every consumer (`buildContribAccounts`, `buildContributionDisplaySpecs`, `aggregateContributionsByCategory`, and through it the relocation analysis) routes through this                                                                |
| Contribution specs                 | `buildContributionDisplaySpecs()`                                             | Per-account specs, incl. match via `computeGroupedEmployerMatch()`                                                                                                                                                                                                                                                          |
| Category aggregations              | `aggregateContributionsByCategory()`                                          | Contribution + match totals per account category, incl. match via `computeGroupedEmployerMatch()`                                                                                                                                                                                                                           |
| Account type config                | `getAccountTypeConfig()`                                                      | All account-type behavior (from `ACCOUNT_TYPE_CONFIG`)                                                                                                                                                                                                                                                                      |
| Parent category map                | `getParentCategory()`                                                         | Account type → goal category (Retirement/Portfolio) via config                                                                                                                                                                                                                                                              |
| Mortgage balance                   | `computeMortgageBalance()`                                                    | Amortization from loans + extra payments, or the servicer feed / budget pull in `api_balance` (feed wins)                                                                                                                                                                                                                   |
| Other liabilities                  | `getEffectiveOtherLiabilities()`                                              | `server/services/debts/other-liabilities.ts` — the typed figure (`current_other_liabilities`) + open debts (`isOpenDebt`, at `debtBalance`: the pulled balance while a budget account feeds it) + mapped credit cards; net worth, the year-end snapshot, finalizing a year, the Liabilities page and milestones all read it |
| Financial rules & milestones       | `evaluateMilestones()`                                                        | `lib/pure/advice/milestones/milestones.ts` — Checkup, Milestones page and Retirement readiness all read its results; thresholds in `lib/config/milestones.ts`                                                                                                                                                               |
| Household annual income            | `computeAnnualEarnings()`                                                     | `lib/pure/household/household-income.ts` — salary + the resolved bonus, pre-tax money (incl. bonus-check contributions), FICA wages; the annual tax, Income card, Living Costs and MAGI all read it (never re-sum `salary`)                                                                                                 |
| Household tax                      | `calculateHouseholdTax()`                                                     | `lib/pure/tax/tax.ts` — federal on combined income, SS per person, Additional Medicare on the household above the liability row                                                                                                                                                                                             |
| Roth IRA eligibility               | `buildRothIraView()`                                                          | `lib/pure/contributions/roth-ira.ts` — the Income card panel and the Roth / pro-rata recommendations read it                                                                                                                                                                                                                |
| Holding periods                    | `deriveObservedPeriods()` / `periodOn()`                                      | `lib/pure/investments/holding-periods.ts` — observed periods derived from `holding_observations` on read; entered ones in `holding_periods`; per part (`accountSplits` / `partSharesOn`) only for an account whose feeds are linked per part                                                                                |

### The Salary Profile layer

`jobs` carries no compensation, schedule, W-4, or extra-paycheck-routing
data of its own: it is pure identity and lifecycle (`id`, `personId`,
`startDate`, `endDate`, `isSpeculative`, `employerName`, `title`). Every
number and election a job needs for a live calculation comes from a
**Salary Profile**: `salary_profiles.salaries` maps `jobId` (string key) to
a **complete entry**, `SalaryEntry` (`z.infer` of `salaryEntrySchema` in
`src/lib/db/shapes/json-schemas.ts`):

```ts
type SalaryEntry = {
  salary: number;
  bonusPercent: number; // fraction, 0.12 = 12%
  bonusMultiplier: number;
  monthsInBonusYear: number;
  bonusOverride: { amount: number; year: number } | null; // a set bonus and the year it counts in
  payPeriod: PayPeriod;
  payWeek: PayWeek;
  anchorPayDate: string | null; // null = "no anchor, use startDate" — a real, complete value
  budgetPeriodsPerMonth: number | null;
  w4FilingStatus: W4FilingStatus;
  w4Box2cChecked: boolean;
  additionalFedWithholding: number;
  bonusMonth: number | null;
  bonusDayOfMonth: number | null;
  extraPaycheckRouting: ExtraPaycheckRoutingData | null; // null = none configured
  bonusDestination?: BonusDestination; // "budget" | "spending"; absent = the budget
  otherEarnings?: Record<string, number>; // other pay per check; absent = none
};
```

> **A job either has every required field in a given profile, or none at all.**

There is no partial-pin state, no per-field presence check, and no "resolves
live from the job record" fallback: `jobs` holds nothing to fall back to. A
profile that doesn't mention a job says **nothing** about it. Its pay is not
recorded (null, not $0: "One definition of compensation" below). Every other
field resolves to `undefined`, which every consumer must treat as a real
"incomplete" signal. `mergeSalaryProfileJobFields` and `rowPaySchedule` show
the pattern: exclude, never guess. `salaryEntrySchema` (`json-schemas.ts`) is
`.strict()`, so a partial or stale-shaped entry is rejected at write time.
It also carries every limit: amounts are ≥ 0,
`monthsInBonusYear` 0–12, `anchorPayDate` a real date (1900–2100),
`bonusMonth` 1–12, `bonusDayOfMonth` 1–31, `budgetPeriodsPerMonth` > 0
(null = the schedule's usual number).

**One parse for every salary editor.** A field edit from the Paycheck page
or Profiles → Salary goes through `salaryEntryEdit()`
(`lib/db/shapes/salary-entry-edit.ts`), which checks the value against
`salaryEntrySchema`'s own field, and is saved with `salaryProfile.patchEntry`
(a field-level merge in one transaction — never a whole-`salaries` PUT from
a client copy). Never add a second parse or a second set of limits.

**Pay and elections are one axis** (an owner decision, an accepted
tradeoff): "how much do I earn" and "what withholding/schedule elections
apply" are the same Salary Profile fact. A different W-4 election or pay
schedule at the same income needs a different Salary Profile, or a different
entry within one.

**One definition of compensation.** `resolveCompensation()` in
`lib/pure/household/compensation.ts` is the single place salary-plus-bonus is computed
under a profile entry, and `resolveProfile`, `build-engine-payload`, and the
`salaryProfile.getById` editor preview all go through it. Do not add another
derivation. It returns null for a job with no entry: no pay is recorded, which is
not $0. A page shows that pay as missing. A calculation counts it as $0 through
`countedPay`, and the page that shows the result names the job
(`loadEffectiveSalaryProfileNoted`, `payloadJobYears`).
`mergeSalaryProfileJobFields()` is the single place that merges the other
(non-comp) fields onto a job object. Every router that needs
`payPeriod`/`w4FilingStatus`/etc. on a job calls it.

**A Contribution Profile never touches jobs:** its buckets are
`contributionAccounts` and `deductions` only. How much the bonus is is a
Salary Profile fact. Whether a contribution is also taken from bonus checks
is a per-account contribution election (`contributionAccounts[id].fromBonus`,
absent = no). It is read only through `takesFromBonusCheck()` /
`rowTakesFromBonusCheck()` (`lib/pure/paycheck/bonus.ts`): the account is paid
through payroll (`isPaidThroughPayroll()`, the one definition) and has
`fromBonus`. `bonusCheckContribution` (what the bonus check takes) and the
employer match's pay both read it. An account's match is figured on base
salary. The bonus is added only when the account's own match group is taken
from bonus checks (`matchPayGroupsWithBonus`,
`lib/pure/contributions/employer-match.ts`). A match group is job/person +
account type + parent category, so a Roth/Traditional pair is one account.
One account's election never moves another account's match. Two
consequences, both intentional:

1. **No profile overrides `employerName`.** A different employer is a new
   `jobs` row, which carries its own `employerName`. A real feature limit,
   not a bug.
2. **The W-4, schedule and bonus-date fields are not admin-gated.** They are
   part of a Salary Profile entry, written through
   `salaryProfile.create`/`update`/`duplicate`/`patchEntry`/`removeEntry`
   (all `contributionProfileProcedure`; the editors call `patchEntry`).
   Anyone who can edit a Contribution Profile can set them for any job,
   including where the bonus goes (`bonusDestination`, absent = the budget).
   The UI gates on the same permission
   (`hasPermission(user, "contributionProfile")`, via
   `resolvePaycheckEditTarget`).

**`paycheck_deductions` has no live amount of its own either,** as
`contribution_accounts` has no base contribution value. A deduction's dollar
amount resolves ONLY through a Contribution Profile's `deductions`
active-field entry (`applyDeductionActiveFields`). It follows the rule
`applyContribActiveFields` applies to contribution accounts: no base value,
excluded if absent.

---

## Simulation

The Simulation runs the whole projection many times, each trial with its own random returns. This is what it does today; RULES.md § Known Gaps lists what changes.

- **Trials.** 500 by default (100 to 10,000 accepted), which Coast FIRE probes use too; the strategy comparison runs 200 (`DEFAULT_SIMULATION`, `lib/constants.ts`). At 500, a 90% success rate has a standard error of about 1.3 points. Trial `i` draws from `createPRNG(seed + i)`. The Simulation page's run takes a random seed, cached with the run; Coast FIRE and the strategy comparison use seed 42, so the options they compare share draws.
- **What presets are called.** Each preset's name comes from its key (`SIMULATION_PRESET_LABELS`): `aggressive` is "More stocks", `default` "Balanced", `conservative` "Fewer stocks", `moneyGuy` "Money Guy" and `custom` "Custom". The three built-in names say what each mix holds. `glidePathName` gives the title: "<name> glide path", and "Money Guy" alone, which has no mix of its own to name. "Aggressive", "Moderate" and "Conservative" are retired from the UI (`ratchet/no-retired-ui-word`). The page, the printed report and the chat read that map. `glidePathStocksText` adds the stock share at the household's age ("Balanced · 63% stocks now"). The `label` stored with a preset's row is not read, so an install seeded with "Default" shows "Balanced" without a data change.
- **Where presets come from.** Ledgr ships the `aggressive`, `default` and `conservative` presets with their asset classes, correlations, bucket links (`asset_class_buckets`: each composition bucket to its own class, `other` to none) in `reference-data/simulation-presets.json`. The migrator and every path that rewrites the tables insert the whole set, and only when all of them and `mc_preset_glide_paths` are empty. Those paths are restore, import, "Reset all data" and a new demo schema. They never update a row already there: an install's preset rows are its own. A change to these values reaches existing installs only as a migration. Custom's glide path (`retirement_profile_glide_paths`) is the profile's own, not shipped.
- **The built-in mixes are published ones.** The same file's `built_in_mixes` holds each one's source, what Ledgr filled in, and its line of stocks and TIPS. More stocks is Vanguard's Target Retirement Growth Trusts and Balanced its standard Target Retirement Funds, both by years to retirement. Fewer stocks is John Bogle's "your age in bonds", by age, and never holds more stocks than Balanced (`atMost`). `publishedMix` (`lib/pure/simulation/published-mix.ts`) reads the line as a mix at each whole age for a retirement age, and keeps the rows where it bends. `loadBuiltInMix` takes the plan's retirement age, so each profile's mix follows its own plan. A lever that retires later moves the mix with it. With no plan the age is 65, which the documents assume.
- **A household's own version.** `mc_preset_glide_paths` holds rows for a built-in only while someone has saved their own version in Settings. Those rows are by age, the same for every profile, and name no source. "Go back to Vanguard's mix" deletes them. No rows means the published mix, as an empty `return_rate_table` means the Money Guy rule. A changed document is an edit to the file, and reaches every install that has no rows of its own.
- **Not configured.** One check decides whether a Simulation can run (`simulationNotConfigured`, `monte-carlo.ts`): the run's named preset is missing (never Custom's mix under its name), there are no asset classes, no glide path, or a glide-path age whose active-class weights are more than 0.1 point off 100%. A correlation matrix of the active classes that isn't positive semidefinite also stops it (sim/K4). Such a matrix has no Cholesky factor. A clamped factor would draw a class at many times its variance. Then the Simulation, Coast FIRE (search and probe) and the strategy comparison and analyzer don't simulate: they return `notConfigured` and the cards say what's missing, never a 0% run or "not reachable". The year return ranges on the Investments comparison read the same check and show none.
- **Returns.** An asset class stores a yearly return, the kind it is (`asset_class_params.kind`) and the standard deviation of its simple yearly return. The shipped figures are compounded, as Vanguard publishes its 30-year forecasts. `applyAssetClassOverrides` turns a compounded return into the arithmetic mean that compounds at it, after the household's changes. Draws are log-normal with that mean and deviation (`logNormalParams`, `random.ts`). So one class held alone compounds at its published rate in a typical run, before the return limits and with centring off. Correlations (next bullet) apply to the underlying normal draws, through one Cholesky factor per run. The year's mix is the glide path at the primary person's age that year, interpolated between waypoints, and the blended return is clamped to the preset's limits.
- **Where the correlations come from.** Ledgr worked out the 15 values from public market history, 1961 to October 2026 (`lib/config/class-correlations.ts`). The repo holds the method and the results. It never holds the source data, because Kenneth French's terms forbid redistribution. No script in the repo downloads it. `scripts/gen-class-history.py` works out every class figure and correlation from a folder of the downloads, and lists each file.
  - **Measure:** the correlation of overlapping 12-month total returns, because the Simulation draws yearly returns. Every class uses its whole history. The period was fixed before any result was seen.
  - **Stocks and cash:** French's [data library](https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html): the US market, international stocks and the one-month Treasury bill. International stocks are the International Indices' all-country market return in US dollars from January 1975, then Developed ex US from July 1990. The indices weight countries by their EAFE + Canada weights, and every country in them before 1990 is a developed market. From July 1990 to 2025 the two series compound within 0.4 point a year of each other, with a monthly correlation of 0.997.
  - **US bonds and TIPS:** a 6-year zero-coupon bond, priced each month from the Federal Reserve Board's [Treasury](https://www.federalreserve.gov/data/nominal-yield-curve.htm) and [TIPS](https://www.federalreserve.gov/data/tips-yield-curve-and-inflation-compensation.htm) curves (TIPS from 1999). TIPS add consumer prices ([CPI](https://catalog.data.gov/dataset/consumer-price-index-cpi), not seasonally adjusted) two months late.
  - **International bonds:** 6-year par government bonds, two-thirds German ([Bundesbank](https://www.bundesbank.de/en/statistics), from 1972) and one-third Japanese ([Ministry of Finance](https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm), from 1974). The currency is hedged: the local one-year yield comes off and US cash goes on.
  - **Joining the histories:** Stambaugh (1997), "Analyzing Investments Whose Histories Differ in Length". Each shorter history is regressed on the longer ones, which keeps the matrix positive definite.
  - **How sure they are:** one standard error is about 0.13 on US stocks with US bonds, and 0.20 to 0.24 on stocks with TIPS. US stocks and US bonds moved together before 2000 (+0.43 in 1981 to 1999). They moved apart from 2000 to 2021 (-0.67), and together since (+0.61).
  - **Each stored pair names its source** (`asset_class_correlations.source`): this history, Ledgr's older estimate, or set on the install. No screen edits a correlation. A value changed in the database stays as it was set. The upgrade moves the other pairs only when the whole set still fits together. Otherwise every pair keeps its value, and the Simulation runs as before.
- **Inflation.** With inflation risk on, each year draws one shock around the household's own inflation rates, and the shock moves both rates (`inflation-path.ts`).
- **Success** is the share of trials the plan judge passes (`assessPlan`, DESIGN § Retirement scope and the plan judge). Unmet spending below the materiality floor, $50 or 1% of the year's need, whichever is larger, counts as met, so a trial a few dollars short still succeeds. A failed trial is `depleted`, `penaltyGap` or `shortfall`.
- **Success bar.** 90% (`SIMULATION_CONFIDENCE_THRESHOLD`) for Coast FIRE, the strategy comparison's diagnosis, and the report's on-track verdict and action items (`lib/pure/advice/report/`). The screens' colour tones rate 90% and up best and 75% and up next; a tone judges nothing.
- **Bands** are the 5th to 95th percentiles of each year's retirement balance across all trials (linear between order statistics, R's type 7). Failed trials stay in, at $0 once their money is gone.
- **Today's dollars.** Each trial's figures are divided by that trial's own price index before the percentiles are taken. Every Today's $ figure, simulated or not, is priced at its own date (`yearsToFigure`, `lib/pure/simulation/dollars.ts`). A year's flows have the prices the engine runs that year at: `growth(i)` for year i, 1 for year 0. A year's closing balance is later by the share of year 0 still ahead at the as-of date (`planStartOf`, in whole months). So as of January 1 a year closes at the next year's prices, and as of July 1 half a year on from its flows. Between two whole years a trial's index is joined at the steady rate (`closingPriceLevels`). Last year's balance behind an RMD is priced with the RMD, so the division shown holds in both dollar views. The other views read the flat plan rate through `viewDeflator`.
- **Fixed-return line.** The Simulation's own fixed-return line grows at the growth rate table, as the Fixed-return plan does. The mix's median rate (`portfolioMedianRate`) is what an uncentred run compounds at. It is the geometric mean of the blend's exact mean and deviation, read as a log-normal. The strip's growth tile leads with it, and its tip names the yearly average. A weighted sum of each class's geometric mean understates it, since diversification lowers the mix's drag. The holdings' expected return reads the same rate.
- **The growth split.** The Fixed-return plan always grows at the growth rate table: the Money Guy rule while the table is empty, or the typed table. The glide path never sets its rates. Every Simulation (the page's run, Coast FIRE's search and probes, the strategy comparison and analysis) draws from the active Retirement Profile's glide path. By default it is not centred, so a typical run compounds at the mix's own median rate. An admin turns it on with "Centre the Simulation on my rate table", beside the rate table in Settings → Reference Data → Growth and glide paths. The household setting `simulation_centre_on_rate_table` centres it: each year's blended return is scaled by k = (1 + the table's rate) / (1 + the mix's median rate) (`lib/pure/simulation/return-centre.ts`). Then the table sets the centre, and the class means shape only the swing, with the volatilities, correlations and the glide path. The run's own fixed-return line keeps the table's rates either way. The Investments year return ranges cover past years, before the table's first age, so they stay on the asset classes' own returns.
- **The Money Guy pick.** `GLIDE_PATH_PICKS` (`lib/config/glide-path-picks.ts`) states what each pick runs on: whose mix it takes, and what a typical run grows at. `moneyGuy` takes Balanced's mix and grows at the Money Guy rule, sliding to the plan's own retirement age. It ignores the household's centring setting and a typed rate table, so the name always means one line. With no typed table, that line is also the Fixed-return plan's. VPW's stock share and Benchmarks' target read Balanced's mix. The pick has no `mc_presets` row, so Settings lists three mixes to edit. An older version of Ledgr reads the pick as Balanced, with a note.

---

## Data Model Principles

1. **Person-centric, not employer-centric.** A person has jobs. Jobs change. The person persists.
2. **Generic over specific.** Contribution accounts, savings goals, budget categories — all user-definable.
3. **Snapshots for history, settings for current state.** Time-varying data gets point-in-time records.
4. **Computed values are not stored — with documented exceptions.** Live totals, percentages, and projections are recalculated from source data at read time. **Exceptions** fall into three classes:
   - **(a) The inputs can fail to survive** (snapshots pruned, accounts restructured). Store at finalization or save time, and document the sync or cascade mechanism.
   - **(b) A recorded fact:** a deliberate point-in-time commitment, recorded under whatever was active at save time. Its inputs survive and stay deterministic, but it stays fixed. Something already treats it as settled (a materialized future transaction, a pinned actual), and re-deriving it would change that silently. Document the sync mechanism, or why there is none.
   - **(c) A performance cache** of an expensive computation that is fully reproducible. Nothing downstream treats it as settled. It is safe only when the cache key holds every input that can change the result: an incomplete key serves stale data as fresh. It needs an explicit invalidation path (TTL, version bump or force-refresh).

   Everything else is computed at read time. The stored values:
   - **`projection_cache`** (`lib/db/pg/api-sync.ts`, `src/server/services/projection/projection-cache.ts`) — the deterministic Retirement engine result, the Simulation, and the Coast FIRE Simulation. Coast FIRE keeps its answer and each age's whole run (`coastFireProbes`). The search, Today and "At an age I pick" read that one run per age, so no age runs twice. Class (c).
     - **Key:** a SHA-256 hash of the canonicalized EXACT object passed to the pure calculator, not the raw tRPC input. The router resolves profile IDs into live DB state, so a hash of the tRPC input alone would serve stale cross-device results.
     - **`engineVersion`** is part of the uniqueness constraint. It is a hash of the code of the source files the cached projections run, comments aside. So a comment-only change keeps every row, and a deploy that changes that code invalidates every row; Simulation runs then draw fresh samples. `scripts/engine-hash.ts` writes it to `src/lib/generated/engine-hash.ts` (not committed) before every dev run, build and test run.
     - **TTL 36h.** Eviction is opportunistic (fire-and-forget on write), not a scheduled job, since writes are rare next to reads.
     - **`seed`** is stored with the row: a miss mints one and a hit replays it. So a cached Simulation result is reproducible, not a frozen sample of randomness.
   - **`utility_reading.cost` filled from the budget** (`source` `ynab`/`actual`, the utilities cost feed) — a month's net spend in the mapped budget category. The budget's synced transactions reach back only about a year and a half, so older months can't be recomputed. The household can override any month, and a typed cost is never replaced. Refreshed only by an explicit pull the household reviews. Class (a).
   - **`net_worth_annual`** — finalized year-end records capture point-in-time state (tax location breakdown from a Dec 31 snapshot that may later be pruned). Class (a).
   - **`year_close_records`** — what a close keeps of today's plan and pay, because settings hold only today's values. One row per closed year holds the plan's verdict, the target mix, the employer match terms and the take-home estimate. Each part is its own reading's answer, or "not recorded" with the reason (`src/server/services/performance/year-close-record.ts`). It is written once, in the close's transaction, and nothing syncs it later. A restore replaces the table with the backup's rows. When a year is open again, a new close replaces its row while the year is in progress or just ended. Compare Years reads the verdict and the take-home estimate. No page reads the other parts yet. Class (a).
   - **`annualReturnPct`** — stored on finalized `annual_performance` rows; recomputed on read for non-finalized years. Per-account returns are always computed on read from the row's own figures (`account_performance.annual_return_pct` is not read). A finalized year's stored return may not be reproducible from its rows (an override, imported history), so an edit to that year's account rows or to its category row keeps its basis rather than recomputing it (`rebaseLockedReturn`). Class (a).
   - **`lifetimeGains`, `lifetimeContributions`, `lifetimeMatch`** — cumulative fields on `annual_performance`. A category's lifetime is its latest earlier row's lifetime, else what its own row carried in, plus the year's flows (`lifetimeFrom`). Portfolio's adds each category's latest lifetime and the history kept only in Portfolio rows before any category row (`portfolioRow`). **Cascade rule:** when `account_performance` rows on a finalized year are edited, that year's category and Portfolio rows and the lifetime fields of every later year move by exactly what the edit changed — never re-summed from the first stored year, because a baseline can predate the tracked rows (history carried in at setup, an account that changed category). One path does this for every edit (`syncYearRollups` in `src/server/services/performance/performance-rollups.ts`); without it, corrections to historical data silently drift every forward lifetime total. An edit to a finalized category row (`performance.updateAnnual`) takes the same path (`editAnnualRow`), whether or not account rows count it. Its lifetime, Portfolio and later years' lifetimes move with it. A carry first takes every later year's lock in ascending order (`lockLaterYears`), so a concurrent rebuild of a later year can't overwrite what it moved. Class (a).
   - **Performance account edits** — one write path, `editAccountRow` (`src/server/services/performance/performance-edit.ts`): a row that balanced before stays balanced (when the edit doesn't set the gain, the gain follows), a row with a deliberate gap keeps its gain; `chainNextYear` moves next year's beginning with a changed ending, and that row's gain follows only if it balanced. A preview (`dryRun`) runs this same path inside a transaction and rolls it back — never a second, "what would change" computation.
   - **Reconciliation checks and accepted gaps** — computed on read (`lib/pure/investments/performance-checks.ts`, loaded once in `server/services/performance/performance-checks.ts`), never stored. A household's acceptance (`account_performance.accepted_checks`) stores the gap it accepted, with its own reason; the check comes back as soon as the gap differs. A gain that differs from what its row's balances and money in and out give is a quiet note on the account, not a warning. In the year in progress, an ending from a snapshot later than the last Performance update explains it. The note then gives way to one line under the year with both days (`gainsBehind`). The notes window and the Close year review show each account's gap in any year. Estimated marks (`estimated_fields`) are cleared only by the household confirming a figure (or a snapshot setting the ending from a real balance) — finalizing never clears them.
   - **A Salary Profile entry's `extraPaycheckRouting.baseNetPayPerCheck`** (with the `payPeriod`/`anchorPayDate` it was computed under) — snapshotted by `computeJobNetPayPerCheck` when an extra-paycheck routing rule is saved, under the profiles active at that moment. Class (b): it feeds a materializer that writes real future `savings_planned_transactions`, so browsing another profile must never rewrite it. A write to anything the net pay reads renews it (`net-pay-renewal.ts`, best-effort: it never blocks the write). Those writes are an edit to the **active** Salary or Contribution Profile, a contribution account or a deduction. Other pay, a budget-linked contribution amount and a person's edit count too. Edits to any other profile don't renew it. A switch of active profiles, a Plan applied and a job edit renew it and always rewrite the rows. Other writes rewrite the rows only when the stored net pay changed. Tax tables also move it with no write: a release installs them at start-up, and a new year's take over on Jan 1. So the server renews it once at each start (`instrumentation.node.ts`). It renews it again through `/api/paycheck/net-pay-renewal` once the household's year changes. A job whose net pay can't be stored keeps its saved one. Every write stores it through `netPaySnapshot`, dated with the household's year. Storing the schedule with the amount keeps the generated dates and the net-pay figure from the same moment. `enabled: false` (or no `rules`) pauses routing: the extra paycheck stays regular income.
   - **`budget_income_adjustments`** — the Budget-mode twin of the entry above, written by `budget-income-materializer.ts`. A job is in exactly one mode (`isExtraPaycheckBudgetMode`), so the two materializers cover every job once. One row per (job, month); regenerated by deleting and reinserting future rule rows (nothing references them). Class (b) for the same reason. `budget.computeActiveSummary` reports the real current month's total separately (`budgetIncomeAdjustmentThisMonth`) and never folds it into `netMonthlyIncome` — that figure follows the selected column, so mixing them would let a What-If disagree with itself.

5. **Limits and rules are data, not code.** IRS limits, tax brackets, return rates — all in the DB, versioned by year. Figures set by law and not indexed are the exception: they live in code, each cited (§ The #1 Design Principle, 8).
6. **DB is the single source of truth.** No hardcoded fallback values for user-specific data. Universal mathematical defaults (`DEFAULT_WITHDRAWAL_RATE = 0.04` in `constants.ts`) are acceptable as they represent well-established financial planning conventions, not user data.
7. **Standardized naming.** Tax buckets use canonical keys everywhere: `preTax`, `taxFree`, `hsa`, `afterTax`. Display labels are applied at the UI layer via lookup maps. `parentCategory` (not `goalCategory`) is the unified field name across all tables.
8. **No hardcoded user data.** Never reference specific names, employers, job titles, or other user-specific data in code. Everything comes from the DB. The app must work for any household, not just the current users.
9. **Account type validation is app-level, not DB-level.** `accountType` columns are `text` (not enum), validated at the app layer against `ACCOUNT_TYPE_CONFIG` keys via `accountCategoryEnum()`. This allows adding new account types without DB migrations.
10. **Programmatic account naming.** The server computes `accountLabel`, and all display goes through `accountDisplayName()`, never a direct field read (§ Account Naming). The owner is part of the label, so components must NOT append the owner separately.

11. **Stored settings read leniently.** A stored order, split or override that names an unknown category drops that entry with a warning. A save merges unknown entries back. Only a row the user deleted drops them, and that drop is named.
12. **Tax-table saves.** A negative rate is refused at save. A bracket table with a discontinuity saves with a warning that names the row. Stored tables read as before.
13. **Seed presets only into empty tables.** Reference data seeds a preset table only when every preset table is empty. It never updates an existing row, and never writes a built-in mix's rows.
14. **A negative budget amount is a credit.** A refund or reimbursement is read as it is.

### Data-converting migrations

A migration that rewrites data runs **one converter**, one copy for both paths. `db-migrate.ts` imports it from `src/` (esbuild bundles it into `db-migrate.js`, so the image needs neither `src/` nor the Next build). The reference-data reconcile, the demo-schema stamp and the versioned table list are shared the same way.

- **On a live database** (`db-migrate.ts`): the converter is registered by tag in `MIGRATION_CONVERTERS` (`src/lib/db/migrate/migration-converters.ts`). It runs inside the migration's transaction, in the pending loop and both squash replays. It runs before the tag's SQL when that drops what it reads, and after it when that adds what it writes.
- **On an older backup being restored** (`backup-transforms.ts` → `transformBackupToCurrentSchema`, e.g. `transformV0810ProfileSets`): every backup takes the ladder, one at the install's own version too, which reads as the journal head. The registered converters all run there in one loop, in registry order, which is journal order. A tag stays registered after a squash drops it from the journal. Converters of squashed tags run on a restore only, because the baseline refuses installs older than it. A tag after the baseline also runs on upgrade.
- **A converter** works on snake_case rows (JSON as object or text), is idempotent (below: "What a converter may decide by") and writes only non-default values. The restore path also drops the columns the migration drops.
- **Plain SQL instead.** A migration that only renames or removes a JSON key, moving the value unchanged (no arithmetic, no lookup across rows; migration 0014), can be one SQL file per dialect plus a restore step in `src/lib/db/`. One shared case list holds the three together, and all three must pass it (`tests/db/display-name-custom-cases.ts`). A tag that only copies stored values into new rows, picking each row by a fixed rule, can take the same form (tag 0027). A plain-SQL tag that adds or deletes rows, or drops a table, declares its tables in `SQL_TAG_ROW_COUNTS` (`src/lib/db/migrate/sql-row-counts.ts`). The release gate's row-count check reads them beside the converters' lists. Any conversion that computes a value uses the one converter.
- **The journal.** A new migration's tag reaches `KNOWN_SCHEMA_VERSIONS` from the drizzle journal, so only a data-changing one needs a transform. The journal has two read paths: `version-logic.ts` reads it from disk at startup, and `backup-transforms.ts` bundles it.
- **Applying.** Pending migrations apply strictly, all in one transaction. The schema is checked against the latest snapshot (every table, column and index) before it commits. A failed statement or a missing object rolls everything back and records nothing. Only a squash replay skips "already done" errors (a replayed unique violation included on PostgreSQL), and it runs the same check.
- **SQLite foreign keys.** On SQLite a migration's transaction runs with foreign keys off (a file's own `PRAGMA foreign_keys` is a no-op inside a transaction). So a table recreate's `DROP TABLE` of a parent neither fails nor cascades, and `foreign_key_check` refuses any reference it broke before commit. For the same reason no cascade or set-null fires in a migration or converter, so it deletes children itself.
- **Replaying a recreate.** A replay runs a recreate as a unit and drops only the columns its own entry drops. It skips the recreate whole when a statement is already done or moved past, or when the table has another column the recreate would drop (the database is past it). A column no snapshot of the journal knows (a hand edit) refuses the replay, naming the column, on a database provably before the entry. Such a database still holds a column the entry drops, or lacks every column later entries add. Past the entry the skip is a warning. Any other error stops the replay.
- **A dropped migration table** on an existing install reads as a cleared record. The journal is then replayed only when the schema is past the baseline's. At the baseline's the start is refused, because an install of an older release can hold the same schema.

**What a converter may decide by.** A converter reruns on every squash
replay and every restore, with no signal of what it is past, so each one is
idempotent by construction, and its test must prove it: run twice over
its own output, it writes nothing and every row stays byte-identical
(`tests/db/converter-replay.ts` does this on each path: a backup's tables,
SQLite and PostgreSQL).

- **Allowed:** a gate on structure (a column or key that is empty or
  absent, a missing row, a JSON shape such as the encryption envelope) or
  on a closed-set discriminant (a match type, a contribution method, a
  stored key from a fixed list, a boolean); content computed from the
  values read, once the gate has chosen the row; and an in-place rewrite
  only when it is a projection, giving the same result applied to its own
  output (padding an array, copying a value from its master row, removing
  keys named by a fixed list).
- **Forbidden:** inferring a unit, or "already converted", from a
  magnitude (0.5 is both a whole percent and a fraction), and any in-place
  rewrite that is not idempotent.
- **Frozen:** a later release replays the converter with that release's
  code, so it reads only its tables and its own constants (no live schema,
  config or key list), and it deletes or strips by an explicit retired
  list, never by "not in today's set". Its tables arrive as a deep-frozen
  copy on every path, so changing one in place throws. One boundary: a
  refusal's check (`src/lib/db/migrate/frozen-shape.ts`, the shape as data)
  takes each closed set as its values at the tag and the config's now, and
  its shape takes whatever the live schema takes (a test holds it). The
  restore runs every converter on an older backup, so a value a later
  release adds, or one it retires before its own tag converts it, is never
  refused; nothing is written or deleted by them.
- **Several shapes, one tag:** a tag registers one converter or a list
  that runs in order, each over a fresh read of its tables, so the second
  sees what the first wrote. A list's `beforeSql` converters come before
  its `afterSql` ones, so the restore step, which runs the whole list in
  order, runs them in the live order. A converter returns row updates, inserts
  (the database numbers the row; a restore gives it the table's next id)
  and deletes, all by `id`; they apply as deletes, then updates, then
  inserts, and each must change exactly one row or the migration stops. No cascade or
  set-null runs for a converter, so a delete of a row other rows still
  reference is refused on every path (PostgreSQL's foreign keys from
  `pg_constraint`, SQLite's from `pragma_foreign_key_list`, the restore
  step's from the schema): the converter deletes the children first. The
  restore step checks every write of a result before the first lands.
  A converter inserts only into the tables its `rowCounts.grows` names
  and deletes only from its `rowCounts.shrinks` (the runners refuse any
  other; the release gate's row-count check reads the same lists), and an
  insert names every column but `id`: a restore writes NULL, not the
  column's default, for one it leaves out.
  A tag whose SQL drops a table names it in `rowCounts.drops`: its
  converter's, or its `SQL_TAG_ROW_COUNTS` entry when no converter reads
  the table (tag 0043). The row-count check then requires that table gone,
  and fails on any other table gone (`scripts/row-count-changes.awk`).
  PostgreSQL's pre-upgrade backup also exports each such table while the
  database still has it (`preUpgradeBackupTables` in `db-migrate.ts`). A
  restore of that backup then feeds the table to the converters that read
  it, then strips it. SQLite's backup copies the whole file.
  A squash can fold such a drop into its baseline only when the baseline
  refuses every install that hasn't recorded the drop tag. The v0.11.4
  baseline does: it takes only installs that recorded all of v0.11.3's tags
  ([OPS.md](OPS.md) § Migration squashes), so it folds in tags 0031 and 0038.
  The tag logs one line per phase with the counts.
- **Refusing the start:** rows a converter can't convert without changing
  what they read as make it throw `ConverterRefusal` with a code it
  declares in `refusals` (`src/lib/db/migrate/converter-refusal.ts`):
  the problem, the way out on an upgrade and on a restore, and the field
  names it may name. The runner checks the code, that each refused table
  is one the converter reads and each field is declared, and turns it into
  `MigrationRefusal`: the declared words, row ids and field names, never a
  value. The migration's one transaction (every pending tag) rolls back,
  the migrator logs `migration_failed` with the ids and exits non-zero, so
  the container doesn't start and the previous image still runs. On
  restore it fails the restore before any write, in the restore's words.
  For the same reason a value a converter can't write is named by its
  kind, and a statement the driver refuses by its label and the driver's
  code, never the driver's message.
- **The encryption key:** a converter gets its tables and a context
  whose `encryptionKey()` reads `ENCRYPTION_KEY` when the converter
  asks, after `db-migrate.ts` has loaded `.env` (and from the app's
  environment on restore), through `src/lib/crypto-envelope.ts`, the
  server-free half of the encryption, which the migrator bundle may
  import. A converter asks only when it has something to encrypt, so a
  keyless install with nothing to convert still starts; missing or
  malformed when asked, the key refuses the start as above.
- **A restore reads its source's dialect:** `transformFromSource`
  (`src/lib/db/backup/restore-source.ts`) runs the transforms for the
  backup's `sourceDialect` (a version restore passes the install's own).
  A backup from before v0.8.3 names none: `importBackup` resolves it once
  as the install's own (`installBackupDialect`), and every step reads that.
  From a PostgreSQL source, each string scalar in a jsonb column is its
  JSON text while the steps run, as `selectPg` gives it to the live
  migration, and one no converter rewrote is its string again after; a
  SQLite source runs as it is.
- **Restore-only links:** a backup from before the credentials tag has
  rows its version linked by text on every start (a contribution account's
  performance account, a mapping's portfolio label). Its restore makes that
  match once, by text, in `restoreLinks`
  (`src/lib/db/backup/restore-links.ts`), before the converters. No live
  converter does it: a text match rerun on every replay would re-link rows
  unlinked since. A backup from the tag on skips it.
- **A new migration never recreates a SQLite table** (0005 and 0015 do,
  and replay handles those as above); a shape that seems to need one stops
  for an owner decision.

### A backup's closed-set values

A restore or import checks a backup's rows after the transforms and the
credentials fence, before anything is written (`checkRestoredValues` and
`checkImportedValues`, `src/lib/db/backup/closed-set-columns.ts`). The table there lists every text column
of a versioned table that holds a set the config defines (a test walks the
schema's union-typed columns). A value outside its set takes the column's
default where the owner named one (withdrawal strategy, routing mode,
savings target mode, two parent-category columns, the tax tables' origin,
budget items' sync direction), with a log line and a note in the
restore or import result that the Versions page lists. In any other column it refuses the whole restore or
import, naming each table, column and value, and today's data stays. A row
without the column is left to the insert.

Before that check, a link whose foreign key is `ON DELETE SET NULL` and
whose parent row the backup lacks (a spouse, an RMD target account, a
Plan's profile) is set to null, as deleting that row would have
(`nullDanglingLinks`, `src/lib/db/backup/restore-dangling-links.ts`). The
result names each cleared table and column with its row count, the Versions
page and `pnpm backup:import` list them, and the log names the rows by id.
A link whose parent table the backup doesn't hold is left to the insert;
any other dangling reference refuses the whole restore or import.

### Account Categories

Two `parentCategory` values classify all investment accounts by their goal:

| Category       | Account Types        | Used For                                                    |
| -------------- | -------------------- | ----------------------------------------------------------- |
| **Retirement** | 401k, 403b, IRA, HSA | Retirement projections, contribution engine                 |
| **Portfolio**  | Brokerage            | Portfolio totals only; excluded from retirement projections |

The table shows defaults. A brokerage account can be Retirement-parented (a Retirement brokerage); its `parentCategory`, not its type, decides.

Each account type has a default `parentCategory` in `ACCOUNT_TYPE_CONFIG` (brokerage defaults to Portfolio, retirement accounts to Retirement), read through `getParentCategory()` (`src/lib/config/account-types.ts`). The default sets the initial assignment only. An account's stored `parentCategory` is the single source of truth for behavior and controls all routing: retirement projections include only Retirement-category accounts, and the Brokerage page shows only Portfolio-category accounts. Contribution and retirement routers filter by it (which page owns the account).

**Note:** ESPP, Rollover, Employer Match, Profit Sharing are **sub-types** (`subType` field) of their parent account type — not separate account categories. The 5 account categories are: `401k`, `403b`, `ira`, `hsa`, `brokerage`. Sub-types are defined per account type in `ACCOUNT_TYPE_CONFIG.subTypeOptions`.

**Two words, two meanings.** "All accounts" means every account. "Portfolio money" means the Portfolio-parented accounts. Every account is either Retirement money (the subset used for retirement projections) or Portfolio money; together they are all accounts.

**What Portfolio money may and may not affect (the retirement-scope contract).** Portfolio-parented accounts (savings outside retirement accounts) are never spent in retirement. In the projection engine and everything built on it:

- **Retirement answers read retirement money only** — `retirementBalance` on each year row (every account minus the Portfolio-parented ones, `scopedBalances`): spending strategies, depletion (`retirementDepletionAge`), the plan verdict (`assessPlan`, `lib/pure/retirement/plan-outcome.ts` — the one judge for success/failure everywhere), simulation success, bands and terminal balances, Coast FIRE, strategy comparison, the Social Security / bracket optimizers, tax optimization, relocation, stress tests, nest-egg figures, and Simple tax mode (which simulates retirement money alone).
- **Retirement money never becomes Portfolio money**: a Retirement contribution's overflow and reinvested RMD money go to Retirement brokerages (a projection-only one when there are none), and a retirement lump sum to its category's Retirement parts (a projection-only one when there are none); an employer match that names no parent is Retirement money, spread over its category's Retirement parts; the contribution-rate ceiling caps retirement contributions only. Reinvested RMD money and Social Security past the need are their owner's money (`ownerGroups`). Each owner's share goes to their own Retirement brokerage part, by each RMD's draw or each person's benefit. With no such part, a joint part takes it, then the other parts by balance. A chosen RMD account limits the parts to its own. A Roth conversion's tax is its owner's too (`debitByOwner`): each owner pays by their share of the conversion, read from their Retirement Traditional balances (`traditionalByOwner`). Each share is sold from the owner's own Retirement brokerage parts, then from a joint part, then from the other parts by balance. The sale's gain is priced on the parts that sell (`taxSaleGains`). An IRMAA charge paid from the year's excess is taken back part by part (`takeBackCredit`). Each part gives at most its RMD money less what the tax sale took from it, so money in a joint part is joint. Over-limit money reaches that brokerage in every year (decision C4): the cap pass sends each over-limit row's configured money (`ContributionSpec.configured`), the engine caps it at each year's limits and ages, and the rest overflows; a part year overflows what the row's configured rate puts in over its part less what the part holds (`partOverLimit`), so year 0's late-year rule sends the months after the limit to the brokerage. Pre-tax and HSA payroll money over a limit is wages, so its income tax comes off before the rest is invested (`overflowAfterTax`). That tax is what the year's wages owe with the money in them, less what they owe without it. Each parent's money pays its own. Roth, after-tax and IRA money is taxed already. Only a contribution rate an override sets caps the year's retirement money. The plan's own rate, and a profile switch's, is the rows' configured money as a share of pay. So it caps nothing and never cuts the overflow.
- **Portfolio money is never spent for retirement or moved into it**: brokerage goals, the Brokerage page's ramp and lump sums are Portfolio money; the ramp and a Portfolio lump sum land in Portfolio accounts (a projection-only one when there are none, `rampBrokerages`, `lumpSumParts`), never in a Retirement one. A projection-only Portfolio brokerage stays hidden until it holds money, and the ramp shows on the Brokerage page. Simple tax mode leaves the ramp out, like the rest of Portfolio money, and its notes say so. A Portfolio contribution's overflow (over its IRS limit or account cap) goes to Portfolio brokerages the same way (`creditOverflow`). The rate ceiling never scales it, and a gap year cuts it as Portfolio saving. The brokerage slot carries the year's overflow, year 0's too; `trimOverflow` holds the overflow record to the slot (cents), Retirement's part first. A lump sum is its parent's money (`targetParentCategory`, unset: Retirement's) and lands only in its parent's parts.
- **A gap year's draw covers spending only.** In a year one person's pay is gone before withdrawals start, Portfolio saving (Portfolio-parented contributions and the ramp) comes from the pay left after spending; the part only a draw could fund is skipped, with a warning naming the dollars (`fundGapYearSaving`, `projection-year-handlers/gap-year-saving.ts`). A skipped part takes its share of the match with it, such as a stock plan's discount. Flat employer money stays. Retirement contributions continue as configured.
- **`allAccountsBalance` (Portfolio money included) is for net-worth views only** — FI milestones (liquid net worth = every account plus cash) and the Money Guy benchmark. The `local/no-all-accounts-balance` lint rule enforces the allow-list; `tests/pure/retirement/retirement-scope-invariance.test.ts` proves +$1M of Portfolio money changes no retirement answer.
- **Social Security is entered in today's dollars and grows at the general inflation rate (its COLA) in `socialSecurityForYear` alone** — in today's dollars it stays at what was entered. It is owed from the claim month: the birth month of the year the claim age is reached, at 62 the month after. So the claim year counts its months left, and every reader (taxable Social Security, the spending strategy, the claiming sweep, the Simulation) reads that figure. Its taxable share is taxed with the rest of ordinary income (`computeTaxFromSlots`); any benefit above spending pays that tax first. In a year sized by its need, the benefit left after spending and that tax goes to its owner's part, like unspent RMD money (`reinvestExcess`). An IRMAA charge on top that the need left out is paid from it first. The RMD setting doesn't change this. A year whose strategy sizes the withdrawal spends all of Social Security on top of it.
- **The Spending raise has its own range,** −10% to 20% (`MIN_`/`MAX_POST_RETIREMENT_RAISE`). The engine clamps a stored raise outside it, with a warning, and a settings save refuses one.
- **The Spending raise grows spending in dollars, in place of inflation.** The setting is `spendingRaise`, stored in the column `post_retirement_inflation`. A raise strategy (`spendingRule.laterYears: "raise"`) grows its retirement spending by the raise each year. A blank raise follows inflation (`retirementSpendingGrowth`). Under every strategy, the Retirement budget line that "vs budget" measures against grows by the raise, else inflation. Inflation still grows today's budget to the first retirement year, and it drives prices, tax brackets and Social Security. So a raise below inflation lowers buying power each year. In the Simulation, each year's inflation draw moves both rates by the same amount, so the gap holds (`buildInflationPath`). The chart tooltip, the setting and the Simulation's header and Assumptions panel name both rates.
- **Inflation in the spending strategies: spending-based strategies are real; Vanguard Dynamic's bounds are real; the other percentage floors are nominal.** Fixed, Forgo Inflation, Guyton-Klinger, Spending Decline and RMD Spending before the RMD age build on inflation-adjusted figures. Constant Percentage and Endowment keep their floors in nominal dollars, and say so in their labels: an inflation-adjusted floor would push withdrawals up in bad years, past what the portfolio sustains. Vanguard Dynamic follows its paper, so its year is `w = (1 + π) × clamp(p × B, w₋₁ × (1 − f), w₋₁ × (1 + c))`, with no bounds in its first year. Here `p` is the base %, `B` the retirement balance, `c` and `f` the ceiling and floor, and `π` the year's CPI. So its floor can hold withdrawals up through a long bad stretch, as the paper's does. Constant Percentage, Endowment, Vanguard Dynamic and VPW pay their rate of the balance, so a budget set by year doesn't change what they withdraw.
- **Each spending strategy's reading of its source.** Each strategy that reads a balance reads the retirement balance at last year-end: the year's opening balance, before this year's growth or draws. Guardrails reads its rate as (spending − Social Security) ÷ that balance, with tax left out (§ The Projection Engine). Forgo Inflation follows Guyton's Rule 2: no inflation raise in the year after a negative portfolio return. A balance that falls on draws alone doesn't trigger it. VPW computes its percentage from the payment formula, unrounded, not from the Bogleheads table rounded to 0.1%. By default the percentage stops rising at 10% (setting `cap`, "Most it reaches"). Spending Decline applies one flat real rate, Morningstar's 2025 reading of EBRI spending data, not Blanchett's age curve.
- **The one coupling: RMDs.** A Portfolio-parented Traditional account counts in its owner's RMD (the IRS doesn't care how accounts are categorized). The whole RMD is paid from the owner's Retirement accounts, which raises taxable income; what they can't pay is that owner's RMD shortfall, shown with its 25% excise estimate, and isn't drawn or taxed (RULES.md § Known Gaps).
- **Each person's RMD comes from that person's own Retirement accounts and never spills to a spouse.** `enforceOwnerRmds` (`rmd-enforcement.ts`) pins it to their accounts; an account with no owner counts as the primary person's (`rmdOwnerOf`, one rule for the RMD base and the pins). What their accounts can't pay is their shortfall: since an RMD is a fraction of last year's balance, that means the money is Portfolio-parented, and the warning says so.

**Simulated vs baseline (one display rule).** A nest egg (or end balance) is shown through `simulatedOrBaseline` (`lib/pure/retirement/nest-egg-display.ts`) everywhere it appears — the dashboard's Retirement card and the Retirement page's hero:

- With a simulation for the current inputs: the simulated median at the target age (retirement age, or today when already retired), "Range p25 – p75", and "Fixed-return plan (your growth rates): $X". Today's dollars for a simulated figure come from the Simulation itself (`MonteCarloResult.today`, read through `simulationDollars` in `lib/pure/simulation/dollars.ts`): each trial is deflated by the inflation it ran with before the percentiles are taken. The nominal band is never deflated at the plan's rate afterwards: that would erase the inflation each trial drew. The baseline is deflated at the plan's rate. Trials vary inflation around the plan's own rates, so inflation risk is only the spread.
- Without one: the baseline, labelled "Fixed-return plan", with a pointer to the Retirement page to run the simulation. The dashboard never runs a simulation; it reads the page's cached run.
- A person filter always shows the baseline — the simulation is the whole household's.
- Every surface builds its projection input with `usePlanEngineInput` (and the default simulation is `DEFAULT_SIMULATION`), so the dashboard reads exactly the run the Retirement page made. Cached runs key on the full built input with dates truncated to the calendar day, and expire after 36 h.

#### Performance page display categories

The Performance page's tabs follow each account's own parent category. Money of one parent category is never counted as another's. The type tabs group by what an account is (`accountType` from the `performance_accounts` master table). The **Retirement** rollup counts each account by its stored `parentCategory`, and Portfolio is every account:

| Display Category | Account Types                                                | Derived From                                     |
| ---------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| **Brokerage**    | All brokerage accounts (Long Term, Retirement, ESPP)         | `accountType = 'brokerage'`                      |
| **HSA**          | All HSA accounts                                             | `accountType = 'hsa'`                            |
| **401k/IRA**     | 401k, 403b, IRA                                              | Everything else                                  |
| **Retirement**   | Accounts whose parent category is Retirement, of any type    | `isRetirementParent(parentCategory)`             |
| **Portfolio**    | All accounts combined (a display label, not Portfolio money) | Sum of all categories (tab named "All accounts") |

The type mapping is `accountTypeToPerformanceCategory()` (`lib/config/display-labels/performance.ts`). Annual rollup rows (`annual_performance.category`) and account filtering use these groupings. A Portfolio-parented 401k, IRA or HSA therefore never counts in the Retirement rollup. Every `account_performance` row reads its account through `performanceAccountId` (`resolveMaster`, `lib/pure/investments/annual-rollups.ts`); a row with none, or naming a missing account, throws. A row's stored `parentCategory` is its account's: every writer keeps the two equal.

**Where numbers appear:**

- **All accounts:** Net Worth page, Net Worth dashboard card, Portfolio page, Performance page
- **Retirement-only:** Retirement page, Retirement dashboard card, contribution engine projections
- **By account type:** the Performance page's type tabs, Historical page `portfolioByType` breakdown. **By parent category:** the Performance page's Retirement rollup.

**Data freshness:** Balance snapshot and performance data are updated manually at different times, so totals can differ between pages. The sidebar indicator shows when each was last updated (§ Design Rules).

**User-editable:** `parentCategory` is editable per account on the Portfolio page (its account settings): the account's "goal", Retirement or Portfolio. It moves contribution engine routing, retirement projections and the Performance page's Retirement rollup. It does **not** change which type tab (Brokerage, HSA, 401k/IRA) an account sits in.

---

## Time Resolution

How a date is resolved (the rules: RULES § Time Resolution).

- **One request, one date.** The tRPC middleware makes `ctx.scope` per call (`server/trpc.ts`): `asOf`, the call's instant, and `today`, its household day (`calendarDateOf`). Services take the date as a parameter; a sync job reads the clock once at its run's start; a step after a network fetch may read it again, with a comment. `tests/baseline/one-year-per-request.test.ts` turns the clock to Jan 1 right after a Dec 31 scope is made and checks every query returns the same.
- **Write stamps** read `writeStamp()` (`lib/utils/clock.ts`), the one other clock read: when a row was written, when a cache entry expires, a log line's time.
- **Local days** are the household's: the server runs in the household time zone (Settings → General → Household, `server/data/household-timezone.ts`; `TZ` until it's set, as `.env.example` says). `calendarDateOf`, `ctx.scope.today`, snapshot dates, paycheck and budget dates and year boundaries are local days.
- **A screen's "today" is `useToday()`** (`lib/hooks/use-today.ts`), the household's day in any browser. The dashboard layout sends the server's zone to it (`HouseholdZoneProvider`). A browser's `new Date()` is only an instant: a save stamp, or an elapsed time.
- **SimpleFIN's timestamps become local days at the boundary.** The ingest stores `posted` and `transacted` as the household's day (`server/services/sync/simplefin/ingest.ts` `postedDay`, through `calendarDateOf`). So a transaction near midnight UTC can fall on the day before or after its UTC day. Balance dates, coverage starts, save stamps and the fills' `today` are read the same way. Transactions stored before v0.11.3 keep their UTC day until a sync sends them again (RULES § Known Gaps). A stored day can also come from another zone: the container's before the household's was set, an earlier household zone, or a restored backup. So the void window starts at the latest day any zone gives the window start (UTC+14). A re-added institution's copies pair with the kept rows on the same day first, then a day apart.
- **UTC days** (`utcDayOf`) are the pay calendar's and day arithmetic's (`addDays`). Market days are Eastern trading days (`lib/pure/investments/market-calendar.ts`).
- **A pay-period function takes a `PayCalendarDay`** (`lib/utils/date.ts`), never a raw instant. Three functions make one. `payCalendarDay` takes an instant or a local day and keeps its local day. `payCalendarDayOf` takes a YYYY-MM-DD text. `utcPayCalendarDay` takes a stored date read as UTC midnight and keeps its UTC day. On the result, local and UTC getters read the same day from UTC−12 to UTC+14.

## Settings Belong on Their Pages

> A setting is controlled on the page that uses it, not on a centralized Settings page.

Each page owns its domain data. A user never leaves a page to configure its behavior.

| Data                                               | Managed On             |
| -------------------------------------------------- | ---------------------- |
| Contribution accounts, deductions                  | Paycheck page (inline) |
| Current job salary changes                         | Paycheck page (inline) |
| Mortgage loans, extra payments                     | Mortgage page          |
| Cash, house value, home improvements, other assets | Assets page            |
| Savings goals, allocations                         | Savings page           |
| Performance accounts (the accounts themselves)     | Portfolio page         |
| Performance figures by year                        | Performance page       |
| Full job/salary history                            | Historical page        |
| ESPP gain calculator, Relocation calculator        | Tools page             |

**Exceptions (centralized Settings page),** cross-cutting reference data that no single page owns:

- **People** (name, DOB) and **Household** — foundational identity used across all pages
- **IRS Limits, Tax and LTCG Brackets, IRMAA, ACA/FPL** — yearly, multi-filing-status reference data
- **Growth and glide paths** (the growth rate table by age, the built-in glide paths) — assumption data that feeds every projection, not one page's setting
- **Fixed by Law** — the figures set by law, read-only
- **Integrations** — budget apps, SimpleFIN, Tiingo, SEC fund facts, tax data updates, chat, sync behavior

**On the Profiles page:** the **Retirement Profile** (retirement ages, timeline, income, decumulation plan, taxes, healthcare, Social Security — `retirement_settings`, each person's ages and Social Security on `retirement_profile_people`) lives on the Profiles page's Retirement tab, not the Retirement page. The other profile levers (Salary, Contributions, Budget, Savings) read these same assumptions, so one page holds them all: the reasoning behind Growth and glide paths above. Its Mix section (badge "Simulation") picks one of the five mixes and edits only Custom's rows; the three built-in mixes are edited in Settings. On Money Guy it shows the yearly rates, their source, and what Balanced alone would grow at today (`pickOwnRates`). The Growth rate section's badge names the Fixed-return plan, and the Simulation too while the household centres it on the table.

**Profile settings:** the active Retirement Profile's settings sit in one panel titled Profile, under the profile's name (`ProfileSettingsBand`). It is a `ControlZone`, like the Simulation, Compute and Display panels. On the Retirement page's Projection tab it sits under the headline cards, above the print links and the Simulation bar. Roth & conversions opens with it. Its chips write straight to the profile, behind the shared padlock. Every setting shows with no click, as one `SettingChip`, in three labelled rows (`SettingRow`). When holds the ages and Social Security. Spending holds the strategy, the spending raise and the bracket ceiling. Growth holds inflation, the mix and the returns. Locked and unlocked share one layout. On the Retirement page one Mix chip also shows the profile's glide path and its stock share at today's age, e.g. "Balanced · 63% stocks now" (`glidePathStocksText`). Unlocked, the chip is a picker of the five mixes, which saves through the growth card's writes (`useProfileGrowthWrites`). Locked, it is text. Custom's rows stay in the profile; the three glide paths' contents and the rate table stay in Settings. The Simulation's own inputs are a separate panel, Simulation Assumptions.

---

## Links into Pages

> A link lands on the data it's about, not the top of a page.

- **Senders carry a `Focus`, never a route string.** Recommendations, milestones, data sources, Financial Checkup and dashboard card sections build links with `focusHref` / `<FocusLink>` (`lib/config/focus-topics.ts`). A card header's plain `href="/page"` is the card's general link and stays.
- **One home per topic.** `FOCUS_HOMES` maps each topic (named for the data, never a page) to its route, the page state it needs (`FOCUS_STATE` — typed, so a wrong value doesn't compile) and whether a section is marked. Context belongs to the sender: it picks the topic (a covered bridge → `earlyAccess`; a short year → `projectionYear`), the table never branches. A home is never a redirect page (the redirect drops the query).
- **Pages opt in, they aren't redesigned.** `useFocusedState` for a tab/view, `useFocusReveal` for a collapsed section, `useFocusMatch` for anything else that must reveal itself (a filtered table row), `FocusTarget` / `useScrollToFocus` to scroll to and ring the section. A tab's side effects follow from its value, not its click handler.
- **A focus only opens a view.** It's read from the URL every render (never seeded once), copied into local state when it arrives, and cleared when the user makes a choice. It never writes saved settings, never opens an edit form or unlocks an edit lock, and never changes the active profile, What-If or the Projected/YTD view. A stale id (a deleted goal) lands on the page without an error.
- **Cards:** a linked `Card`'s title is its link; a click elsewhere on the card follows it unless it lands on a control, in a portal, or ends a text selection. Never wrap a card in `<a>` — links inside it would nest.
- Enforced by `tests/lint/focus-links.test.ts` (no route literals in senders; every topic's home renders its target and reads its state; no redirect homes).

---

## ESPP Accounting

> **ESPP data comes from the ESPP provider's statements. These rules define how those raw figures map to `account_performance` fields.** Any change to ESPP data entry must be consistent with these decisions.

### Accounting decisions

1. **Payroll-year attribution.** Purchase lots belong to the year payroll was withheld, not the settlement year. A lot whose purchase date is in one year and settlement date in the next is a contribution of the purchase year.

2. **`total_contributions` = market value at purchase:** Form 3922 box 4 (FMV on the exercise date) × box 5 shares, not the employee's out-of-pocket cost. This is consistent with how 401k/HSA employer match is handled — total always includes both sides.

3. **`employer_contributions` = that market value − cost basis** (the plan's discount, whatever it is). This is the "employer match equivalent" — it is not a cash contribution by the employer, just the discount portion tracked separately for reporting.

4. **`rollovers` on the ESPP (source) account = negative.** Wire transfers from the ESPP provider to the destination brokerage are outgoing rollovers. Record as negative values. Use the YTD total from the provider's statement, not individual transaction amounts.

5. **`rollovers` on the destination brokerage account = positive.** The same dollar amount appears as a positive incoming rollover on the destination brokerage row. `total_contributions` on the destination must be `$0` — the incoming money is a rollover, not a new contribution.

6. **`computeGainLoss` subtracts rollovers in both directions.** `gainLoss = ending − beginning − contributions + distributions − rollovers + fees`. Outgoing rollovers (negative) add back to G/L; incoming rollovers (positive) subtract from G/L. Both are correct — the ending balance at both accounts already reflects the transfer.

7. **Dividends that stay in the account are not `distributions`.** They are already in the ending balance — or in a later transfer out, counted in `rollovers` — so recording them as `distributions` too counts them twice in the gain. `distributions` is only money paid out to the owner that isn't a transfer to another tracked account (e.g. a dividend paid straight to a bank account).

8. **Brokerage commissions = `fees`.** Foreign withholding tax on dividends also goes in `fees`.

9. **Two basis figures, by name.** `cost_basis` records the price paid (as on Form 3922). The Projection's tax basis for a sale is the market value at purchase, since the discount is taxed as pay, not as gain. Shares the projection buys get it: contributions and match (here the discount, rule 3) both add basis 1:1 (§ Savings Page Architecture). Shares held today start from the entered cost basis raised to market value (`rowBasisOf`): × recorded contributions ÷ (recorded contributions − employer part), over every recorded year. With no recorded discount, they start from the price paid. The Performance page's Unrealized counts from the price paid, and its help says so.

### Source documents

Raw provider inputs (withheld, market value, gross proceeds, commission, dividends) are kept in a local audit file (a private note, not in the repo). Verify DB values against it before editing ESPP rows.

---

## Pragmatic Deviations

Documented deviations from general architectural rules, kept for pragmatic reasons:

1. **Resolution helper lives in `src/server/services/`, not `override-resolution.ts`**: Profile resolution requires DB access. The engine layer (`lib/pure/engine/`) is pure functions with no DB. Splitting into two layers adds complexity without proportional benefit at current scale. Revisit if override resolution logic grows beyond ~50 lines.

2. **Zod validation for a profile's active fields is manually defined, not derived from config**: `contribAccountActiveFieldsPatchSchema` / `deductionActiveFieldsSchema` / `salaryEntrySchema` are hand-written rather than derived from the Drizzle schema or `ACCOUNT_TYPE_CONFIG` — derivation adds abstraction with the risk of rejecting valid values if it has bugs, and the hand-written schemas are easy to audit at the current field count. Which fields a profile holds is still read from these schemas, never a hand-kept list (`lib/db/shapes/profile-fields.ts`). They hold 29 fields today (17 in a salary entry, 11 on a contribution account, 1 on a deduction), hand-written by the owner's decision. Revisit at ~40 fields or if they change often.

3. **Plans keep the internal name `scenarios`** (table, router, permission key `scenario`): renaming would be a migration plus an RBAC-data change for no user-facing gain. Everything user-facing says "Plan".

---

## Deployment

Live in production (self-hosted Docker). Procedures — deploy, release, rollback, backups — are in [OPS.md](OPS.md).

| Concern          | Implementation                                                                                                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Image            | 3-stage Dockerfile (deps → builder → runner), digest-pinned `node` Alpine base, Next standalone output                                                                                                                                                                                                       |
| Compose          | `read_only`, `cap_drop: ALL`, `no-new-privileges`, localhost port binding, CPU + memory limits                                                                                                                                                                                                               |
| Health           | `GET /api/health` (status + version); `GET /api/health/detailed` (authenticated: pool, budget API, sync times)                                                                                                                                                                                               |
| Security headers | CSP per page with a per-request nonce from `src/proxy.ts` (`script-src` without `unsafe-inline`, `unsafe-eval` or `strict-dynamic`: a script from another origin needs `strict-dynamic`), every page per request, a no-script CSP on `/api`, HSTS, `X-Frame-Options: DENY`, Permissions-Policy               |
| Migrations       | `db-migrate.ts`, bundled with the `src/` modules it imports by esbuild (`pnpm build:migrator`; better-sqlite3 stays external), runs from the entrypoint before the server: pending migrations (with a pre-upgrade backup), then the reference-data seed. Data-converting migrations: § Data Model Principles |
| Monitoring       | Structured JSON logs                                                                                                                                                                                                                                                                                         |

---

## Design System

Shared UI primitives live in `src/components/ui/`. Import each from its own file (`@/components/ui/button`); there is no barrel.

### Design Tokens

Defined in `src/app/globals.css` as CSS custom properties with light/dark overrides.

**Surfaces:**

| Tailwind class         | Use                                   |
| ---------------------- | ------------------------------------- |
| `bg-surface-primary`   | Card/panel background                 |
| `bg-surface-secondary` | Page sections, secondary panels       |
| `bg-surface-elevated`  | Hover states, interactive surfaces    |
| `bg-surface-sunken`    | Recessed areas, code blocks           |
| `bg-surface-strong`    | Skeleton placeholders, strong accents |

**Text:**

| Tailwind class   | Use                         |
| ---------------- | --------------------------- |
| `text-primary`   | Headings, primary content   |
| `text-secondary` | Body text, descriptions     |
| `text-muted`     | Help text, secondary labels |
| `text-faint`     | Disabled text, timestamps   |

Every text token passes WCAG AA (4.5:1) on `surface-primary` in both modes. `text-faint` has only a little less contrast than `text-muted`.

**Borders:** `border-default` (standard), `border-subtle` (dividers), `border-strong` (inputs, emphasized).

**Solid fills** carry `text-on-solid` (white) on top. They keep one value in both modes, because the dark palette remap turns `-600` shades light, and white on a light fill fails contrast:

| Tailwind class     | Value             | Use                                            |
| ------------------ | ----------------- | ---------------------------------------------- |
| `bg-solid-accent`  | blue-600 #2563eb  | Primary buttons, chosen chips, pills and tabs  |
| `bg-solid-danger`  | red-600 #dc2626   | A dialog's destructive confirm                 |
| `bg-solid-warning` | amber-700 #b45309 | Display-zone pills, a warning confirm, banners |
| `bg-solid-success` | green-700 #15803d | A filled success control                       |

Each has a `-hover` shade one step darker. `solid-accent-deep` (indigo-700 #4338ca) is the far end of the Net Worth hero's gradient. A new filled control never pairs `text-white` with a palette shade. The older `bg-<hue>-600 text-white` sites move to these tokens page by page.

**Status colors** — sourced from `STATUS_COLORS` in `lib/utils/colors.ts`
(one literal-Record lookup, not hardcoded per call site). Amber uses
`text-amber-800` rather than `-700` because `-700` fails WCAG AA 4.5:1
contrast on `bg-amber-100` — this applies to
plain status text too, not just filled badges/alerts, so there is only
one canonical shade per color rather than a lighter "text-only" variant:

| Context      | Classes                                                            |
| ------------ | ------------------------------------------------------------------ |
| Error        | `text-red-700`, `bg-red-100 border-red-300`                        |
| Warning      | `text-amber-800`, `bg-amber-100 border-amber-300`                  |
| Success      | `text-green-700`, `bg-green-100 border-green-300`                  |
| Info/link    | `text-blue-700 hover:text-blue-800`, `bg-blue-100 border-blue-300` |
| Danger hover | `hover:text-red-700`                                               |

Consumers include `Badge`, `toast.tsx`, `plan-health.tsx`'s `CalloutLine`
and the status rows on Milestones, Recommendations and Settings.

### Component Catalog

Run `ls src/components/ui/` for the live list (<!-- AUTO-GEN:uiComponents -->57<!-- /AUTO-GEN --> components). Each
component exports a `*Props` type with the full prop contract — read the file
directly rather than maintaining a duplicate table here.

Anchor primitives (covered above): `Button`, `Badge`, `AccountBadge`, `Card`,
`Skeleton*`, `EmptyState`, `Tooltip`, `HelpTip`, `DataTable`, `PageHeader`,
`ErrorBoundary`, `QueryBoundary`, `Modal`, `Popover`, `Tabs`,
`SegmentedControl`, `ChartFrame` (each in § Layout Patterns). Imperative
dialogs: `confirm()`, `promptText()`. Toast hook: `useToasts()`.

### Layout Patterns

**Responsive grids** (never use `grid-cols-N` without a responsive prefix). Content inside a `ProfileTabLayout` pane uses container prefixes (`@lg:`, `@xl:`), never `sm:` or `md:`: the pane is narrower than the screen. The contributions section under the Retirement page's table does too.

```
grid-cols-1 sm:grid-cols-3 gap-4      -- Summary cards
grid-cols-1 md:grid-cols-2 gap-6      -- Side-by-side sections
grid-cols-2 sm:grid-cols-4 gap-4      -- Stat grids
grid-cols-1 sm:grid-cols-2 gap-x-4    -- Data grids inside cards
```

**Page loading** (`components/ui/query-boundary.tsx`):

```tsx
const summary = trpc.assets.computeSummary.useQuery(targeting);
if (queryPending(summary))
  return (
    <QueryBoundary
      query={summary}
      what="asset data"
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-1/3" />
          <SkeletonChart />
        </div>
      }
    />
  );
```

- `queryPending` is true while a query loads or after it fails. A disabled
  query is neither, so the page renders its no-data branch.
- While loading, the boundary shows the `fallback` unchanged. After 20 s
  (`SLOW_LOAD_MS`) it adds a "Still loading…" line, with no Retry: a
  second request would only repeat the running one.
- A failure shows "Failed to load <what>: <message>" (`errorText`: a
  failed service's own sentence when the server wrote one) and a Retry
  that refetches the failed queries; while they run it is disabled and
  says "Retrying…". A refused demo profile shows its own message without
  Retry; Providers then swap the page for the demo picker.
- `query` takes one query or a list, which may hold a hook's gate queries
  (`usePlanEngineInput().gate`: what `ready` waits on), so a failed input
  shows instead of a wait. A hook that combines queries passes `error`,
  `isLoading` and a `refetch` for the failed ones.
- A card passes `frame` to keep both states inside the card
  (`CardQueryBoundary` in `components/dashboard/utils.tsx`).
- Never `if (isLoading || !data) return <Skeleton />`: a failed query has no
  data either, and its skeleton never ends. The skeleton-returns finder in
  `tests/lint/violations.test.ts` fails a new one.

**Dialogs** (`components/ui/modal.tsx`): every dialog renders through
`Modal`; mounting it opens it. It owns the backdrop (one shade, one layer
above toasts; the first-run wizard keeps its own shade through
`layer="firstRun"`), the name (`label` or `labelledBy`), and focus: focus
moves inside, Tab and Shift+Tab stay there (a Tab from outside goes back in),
and closing returns it to the opener when the opener is still on the page.
Only the dialog on top (the highest layer's newest) takes focus. Escape and
the backdrop click close it unless `closeOnEscape` or `closeOnBackdrop` is
false: a dialog whose write is running (push, finalize, restore, import)
passes false while it runs. `placement` docks a side panel (`right`) or a
command palette (`top`). `ConfirmDialog` (`confirm()`, `promptText()`) and
`PushPreviewModal` render through it.

**Popovers** (`components/ui/popover.tsx`): a menu or picker that floats
over a card (`layer="card"`) or the page (`layer="page"`) renders through
`Popover`. Its click-catcher closes it and swallows the outside click, so
that click doesn't also act on what's underneath. A hand-built
`fixed inset-0` overlay is counted by `ratchet/no-fixed-inset-overlay`: only
the mobile sidebar's drawer backdrop is left.

**Tabs and option groups:** a strip of tabs is `Tabs`
(`components/ui/tabs.tsx`), a choice among a few options is
`SegmentedControl` (`components/ui/segmented-control.tsx`). Both take a
`look` (the look tables at the top of each file); a new strip picks an
existing look, and a new look is a design decision. `SegmentedControl` has
three. `bordered` fills the chosen option. The tray comes in two sizes:
`tray-sm` for a dense row or card, `tray-md` for a page's or panel's own
choice. `fill` spreads the options over the width. Both are one Tab stop: arrow
keys, Home and End move the choice (`moveChoice`,
`components/ui/arrow-keys.ts`). The `side` look is a column from md, so Up
and Down move it too, and its strip is `aria-orientation="vertical"`. `Tabs` is a `tablist`; give it `id` when
the chosen tab's content sits in one element, which spreads
`tabPanelProps(id, value)`. `SegmentedControl` is a `radiogroup` and needs
`ariaLabel`. `ratchet/no-raw-tablist` counts a hand-written `role="tab"`,
`"tablist"` or `"radiogroup"` outside `components/ui`.

**Buttons** (`components/ui/button.tsx`, the classes in `button-looks.ts`)
have six looks, all `rounded`, in sizes xs, sm and md:

| Look                       | Use                                                             |
| -------------------------- | --------------------------------------------------------------- |
| `primary`                  | The one main action of a form or panel                          |
| `secondary`                | Other actions; its border is the input border                   |
| `ghost`, `IconButton`      | Quiet actions; `IconButton` holds one icon and needs aria-label |
| `danger`                   | Only the confirming button of a destructive dialog              |
| `danger-ghost`             | Delete or Remove in a list or row; `TextAction` danger is it    |
| `TextAction` link / muted  | A text-only action: blue (underlined on hover), or text-muted   |
| Chip, Segmented, `PillBtn` | On/off and pick-one-of-N (`ChipToggle`, `SegmentedControl`)     |

An `IconButton`'s aria-label is also its hover tooltip, unless a `title` says more.

A link styled as a button is `ButtonLink` (`components/ui/button-link.tsx`);
a plain `<a>` that needs a full page load takes `buttonClasses(look, size)`.

**Boxes** come in six types, with one radius per level: a panel is
`rounded-lg`, a control `rounded` and a chip `rounded-md`.

| Box                  | Use                                                                       |
| -------------------- | ------------------------------------------------------------------------- |
| `Card`               | Every panel: `p-3 sm:p-4`, its title as today, `SectionHeading` inside    |
| `ControlZone`        | A "TITLE — why" band of controls, on Retirement only                      |
| `Callout`            | A note: info, warn, error or success; `WarningBox` is its warn lines      |
| `FigureTile`         | One figure, its name and a note; `boxed` draws its frame                  |
| `TableFrame`         | A table's one scroller, with `TABLE_HEAD_CELL`, `TABLE_CELL`, `TABLE_ROW` |
| `Modal`, `confirm()` | A dialog: Cancel is `Button secondary`, the confirm `primary` or `danger` |

A Callout's shades are each in the dark remap, so it needs no `dark:` class.
A figure's name is a text-muted caption and its value `text-xl font-semibold`.
A boxed figure's value is `text-lg` below `sm` and `text-xl` from `sm`, so two figures fit a phone's row.
A panel inside a Card is `PANEL_BOX` (`ui/panel-box.ts`), a light border box with no shadow. Its title is a `SectionHeading`, as is a chart's title.
Money in a figure tile is whole dollars (`FigureTile money`, `TILE_MONEY_DECIMALS`); a table keeps cents.
A status colour in a figure uses the AA text shades (green-700, amber-800, red-700) with a mark or a word.
A ring's stroke is the -600 shade. `gainLossTextColor` and `overUnderTextColor` give the -700 shades.
A wide table keeps its own cell density; only its frame and header row follow `TableFrame`.
A sideways scroller shows the scroll-edge cue (`ui/scroll-edges.tsx`): a fade on the side that has more.
`TableFrame` and the scrolling `Tabs` strips read it; a strip also scrolls its chosen tab into view.
A wide table's first column takes `TABLE_FIXED_CELL` below `md`: it stays put, 88px to 36vw wide, with a shadow once scrolled.
In a Card, `TABLE_FIXED_CARD` adds the card's solid surface, so the scrolled cells pass under it.
A group heading that spans every column can't stick, so its text does (`year-compare/section-card.tsx`).

**Charts:** every Recharts chart renders in `ChartFrame`
(`components/charts/chart-frame.tsx`), named as an image and described by an
sr-only summary of the values it plots (§ Design Rules).

**The primitives:**

| Need                                             | Use                                                                                                      |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| A button                                         | `Button` where its look matches; a raw `<button>` is counted by `ratchet/no-raw-button`                  |
| A page's or card's loading and failed states     | `QueryBoundary`, `CardQueryBoundary`                                                                     |
| A dialog or side panel                           | `Modal`                                                                                                  |
| A floating menu or picker                        | `Popover`                                                                                                |
| Tabs                                             | `Tabs`                                                                                                   |
| A choice among a few options                     | `SegmentedControl`; an on/off switch is `Toggle`                                                         |
| A pick in a list                                 | `Checkbox` (`components/ui/checkbox.tsx`)                                                                |
| A status chip that changes its value on click    | `Badge` with `onClick`                                                                                   |
| A button that shows or hides what follows        | `DisclosureButton`, with `DisclosureChevron` when the header lays out its own chevron                    |
| A chart                                          | `ChartFrame`                                                                                             |
| A row or element that acts on click              | `asButton(onPress, expanded?)` (`components/ui/as-button.ts`): focusable, Enter and Space act as a click |
| An expanding row's chevron                       | `ExpandRowButton`, inside the row whose `onClick` toggles it                                             |
| A sorting column header                          | `SortableHeader` (a `th` with `aria-sort`)                                                               |
| A clickable cell (an inline edit, a mode switch) | `CellButton`                                                                                             |
| A labelled form control                          | `FormField`, or a `<label htmlFor>` matching the control's `id` (`useId()`); otherwise an `aria-label`   |
| A date                                           | `formatDate` (`lib/utils/format.ts`) with a preset                                                       |

A clickable element with no keyboard path is counted by
`jsx-a11y/click-events-have-key-events` and
`jsx-a11y/no-static-element-interactions`; a control with no accessible name
by `ratchet/no-unlabeled-control`; a hand date format by
`ratchet/no-hand-date-format`.

### File Organization

| Directory                               | Contains                                                                                                                                                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(dashboard)/<route>/`          | `page.tsx`, a thin server page, and `<route>-content.tsx`, the client component it renders; hooks and parts only that route uses sit beside it                                                             |
| `src/components/ui/`                    | Shared primitives (§ Layout Patterns), and the keyboard helpers `as-button.ts` and `arrow-keys.ts`                                                                                                         |
| `src/components/forms/`                 | `FormField`, `FormInput`, `FormSelect`                                                                                                                                                                     |
| `src/components/charts/`                | `ChartFrame`, the chart summary text and shared chart parts                                                                                                                                                |
| `src/components/layout/`                | The app shell: sidebar, scenario bar, quick search, data freshness, demo banner                                                                                                                            |
| `src/components/dashboard/`             | The dashboard's cards                                                                                                                                                                                      |
| `src/components/retirement-projection/` | The projection card (`index.tsx`, `projection-card/`), the table and its rows' view models (`table/`), the Simulation (`simulation/`), "Changes by year" (`overrides/`) and the advisor report (`report/`) |
| `src/components/debts/`                 | The mortgage and liabilities cards                                                                                                                                                                         |
| `src/components/help/`, `methodology/`  | The help page's and the methodology pages' content                                                                                                                                                         |
| `src/components/<feature>/`             | One folder per feature (budget, contributions, paycheck, profiles, savings, portfolio, performance, settings, …); a large part is a subfolder                                                              |

A component file's chart summary sits beside it as `<chart>.summary.ts`.
A hook's home is one of three, by who uses it, with no `hooks/` folders
(RULES § Coding Conventions).
