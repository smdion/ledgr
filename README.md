# Ledgr

A self-hosted personal finance dashboard for income, budgets, investments, net worth and retirement projections, all in one place. It runs on SQLite with no configuration, or on PostgreSQL; both are supported equally. It needs no outside service. Syncing with a budget app is optional.

## What Ledgr covers

Ledgr covers what is common to American households: one or two adults on one federal return, with W-2 pay. It does not cover everyone: state income tax, self-employment and separate returns are not in it. The full list is in [RULES § What Ledgr covers](docs/RULES.md#what-ledgr-covers).

## Features

### Planning and projections

- **Retirement planning:** a year-by-year Projection from today to the end of retirement, and a **Simulation** (Monte Carlo) beside it, checked against the Trinity Study.
  - Each person's retirement age, Social Security amount and start age, and raises before retirement.
  - Nine withdrawal strategies: Fixed, Forgo Inflation After Loss, Spending Decline, Constant Percentage, Endowment, Vanguard Dynamic, Variable Percentage Withdrawal, Guyton-Klinger and RMD Spending.
  - Three ways to choose which account pays. **Bracket Filling** draws Traditional money up to a target tax bracket, then the cheapest remaining source each year. **Waterfall** draws accounts in a set order. **Percentage** draws fixed shares.
  - Required withdrawals (RMDs), the age-65+ standard deduction, the temporary OBBBA senior deduction, the Medicare surcharge (IRMAA) with its two-year lookback, the Rule of 55, early-withdrawal penalties, lump sums, and Roth conversions with a search for the best target bracket.
  - Retirement answers count retirement accounts only. Savings tagged Portfolio never prop up the plan.
- **Profiles and Plans:** Salary, Contribution, Budget and Retirement profiles, each its own complete set of assumptions. A **Plan** is a saved set of one of each, applied in one step. A Retirement Profile can keep a specific tax year's tables.
- **Projection Health:** a card that flags a glide-path mismatch or rosy assumptions.
- **Print Full Report:** an executive summary, the Simulation's risk analysis, the withdrawal strategy in words, a watchlist of Medicare surcharges, action items and a short year-by-year table.
- **Coast FIRE:** your Coast FIRE age, and a check for any age between now and your planned retirement.
- **Tax Buckets:** how much of each balance you can reach now, free of penalty and free of tax.
- **What-If:** try changes in a sandbox that never touches your active profiles, and save the result as profiles if you want to keep it.
- **Milestones and Recommendations:** Money Guy, Bogleheads and Fidelity rules and your own goals, judged once, and a ranked list of what to do next.

### Core modules

- **Paycheck:** gross to net, with federal withholding, FICA, Additional Medicare Tax, deductions and 401k/HSA/IRA contributions, for several pay schedules, filing statuses and tax years.
- **Budget:** budgets by category and profile, extra paychecks, spending against targets, and optional two-way sync with YNAB or Actual Budget.
- **Portfolio:** balances over time for every account, by snapshot. A snapshot can be pushed to YNAB or Actual.
- **Contributions:** savings rate, each person's accounts, employer match, IRS limits, money for the prior tax year, and a comparison of contribution profiles.
- **Net Worth:** assets and debts year over year, the trend, and progress to financial independence.
- **Savings Goals:** funds with an allocation per profile, planned transactions and projections, with optional links to YNAB or Actual categories.
- **Mortgage:** amortization tables, refinance comparison and extra payments.
- **Expenses:** spending by category.
- **Assets and Liabilities:** real estate, vehicles and other assets, beside your debts.
- **Performance and Historical:** each account's money in, gain and return, and each year's record.
- **Benchmarks:** holdings and fund facts, your mix against your target glide path, costs, and how the same money would have done in an index.
- **Taxes:** this year's household tax, Roth IRA eligibility, and a comparison of retirement withdrawal choices.
- **Relocation** (in Tools): the earliest safe year to move, and what the move does to your plan.
- **Upkeep:** utility services and meter readings.
- **Chat** (optional): ask questions about your own figures and transactions, answered by Claude. It is off until an admin saves an Anthropic API key.

### Platform

- **Tax figures as cited data.** Each shipped year (2025 to 2027) is checked against the IRS's published figures. They are stored by year and filing status, and an admin can edit them in Settings.
- **Two roles.** An admin edits; a viewer looks. A local admin is always an admin. With Authentik OIDC, the people in one group are admins and everyone else is a viewer. Only an admin opens the pages that hold keys and connections, runs a sync, or exports and restores a backup.
- **Backups.** Scheduled database snapshots (daily by default), a backup before an upgrade's migrations, and export and import ([OPS § Backups](docs/OPS.md#backups)).
- **Setup wizard and demo.** Guided first-run setup. A read-only demo runs as its own server (`DEMO_ONLY`), with a profile chooser and no login.
- **Raw Data Browser.** An admin-only view of every table, with JSON export.
- **Help.** A walkthrough of every feature, and a glossary.
- **Dark mode and accessibility.** Light and dark themes, WCAG AA contrast, reduced motion, keyboard navigation and screen-reader support.

## Quick Start

### Docker Compose (recommended)

```bash
git clone https://github.com/smdion/ledgr.git && cd ledgr

cp .env.example .env
# Edit .env: set NEXTAUTH_SECRET, CRON_SECRET and ENCRYPTION_KEY (see below)

# SQLite, zero config:
docker compose up -d

# Or PostgreSQL (also set POSTGRES_PASSWORD in .env):
# docker compose -f docker-compose.postgres.yml up -d
```

On first launch, migrations run by themselves and the sign-in page asks you to create the first admin. The onboarding wizard then sets up your household.

Creating the first admin needs the one-time setup code from the server's log, so nobody else can claim a new install:

```bash
docker logs ledgr 2>&1 | grep setup_code
```

Use the newest line. Each restart makes a new code, until an admin exists.

Both compose files pass every variable in `.env` to the container, so the optional ones below need no compose edits. Until each required variable is set, `docker compose` refuses to start and names the one that's missing.

### Generate secrets

```bash
# Each is an independent random 32-byte base64 value
openssl rand -base64 32   # NEXTAUTH_SECRET
openssl rand -base64 32   # CRON_SECRET
openssl rand -base64 32   # ENCRYPTION_KEY
```

Keep `ENCRYPTION_KEY` with your backups: the saved credentials in a backup can't be read without it.

## Configuration

Ledgr is configured with environment variables. Copy `.env.example` to `.env` and adjust.

### Required

| Variable          | Description                                                                                                                                                                                     | Default                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `NEXTAUTH_URL`    | Full URL where the app is hosted. Set it when that isn't the default                                                                                                                            | `http://localhost:3000` (the sample compose file) |
| `NEXTAUTH_SECRET` | Random secret for session encryption                                                                                                                                                            | _(none — must set)_                               |
| `AUTH_TRUST_HOST` | Trust the `X-Forwarded-Host` header (set `true` behind a reverse proxy)                                                                                                                         | `true` (the sample compose file)                  |
| `CRON_SECRET`     | Secret token for cron and health API calls. In production, startup fails without it                                                                                                             | _(none — must set)_                               |
| `ENCRYPTION_KEY`  | 32-byte base64 key that encrypts saved credentials (AES-256-GCM). In production, startup fails without it. A `DEMO_ONLY` server runs without it, but the sample compose files still ask for one | _(none — must set)_                               |

### Optional — database

| Variable       | Description                                                                                    | Default           |
| -------------- | ---------------------------------------------------------------------------------------------- | ----------------- |
| `DATABASE_URL` | PostgreSQL connection string (e.g. `postgresql://user:pass@host:5432/ledgr`). Omit for SQLite. | _(none — SQLite)_ |
| `SQLITE_PATH`  | Path to the SQLite database file (used only when `DATABASE_URL` is unset)                      | `data/ledgr.db`   |

### Optional — tax data updates

| Variable              | Description                                                                    | Default                          |
| --------------------- | ------------------------------------------------------------------------------ | -------------------------------- |
| `LEDGR_TAX_DATA_SYNC` | `off` disables the weekly check for community tax-data releases on this server | _(on when an admin turns it on)_ |

### Optional — authentication

| Variable                | Description                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_AUTHENTIK_ISSUER` | Authentik OIDC issuer URL (e.g. `https://auth.example.com/application/o/ledgr`). Without it, sign-in is local admin only                                                                                                                                                                                                                                                                     |
| `AUTH_AUTHENTIK_ID`     | Authentik OIDC client ID                                                                                                                                                                                                                                                                                                                                                                     |
| `AUTH_AUTHENTIK_SECRET` | Authentik OIDC client secret                                                                                                                                                                                                                                                                                                                                                                 |
| `DEMO_ONLY`             | `true` for a demo-only server: no login, read-only, with a profile chooser. Choosing a profile needs PostgreSQL                                                                                                                                                                                                                                                                              |
| `TRUSTED_PROXY_HEADER`  | Which header names the client for rate limits and the sign-in throttle. Unset uses X-Real-IP, else the last X-Forwarded-For hop: safe only behind a proxy that overwrites them, like SWAG. `x-real-ip` or `x-forwarded-for` trusts only that one. `none` (no proxy in front) puts every visitor in one shared bucket, so 5 failed sign-ins from anyone lock every visitor out for 15 minutes |
| `ALLOW_DEV_MODE`        | `next dev` only: `true` skips sign-in and makes every request an admin (without it, a read-only viewer). Refused in production builds                                                                                                                                                                                                                                                        |

### Optional — alerts

| Variable                  | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Default        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `LEDGR_ALERT_WEBHOOK_URL` | An `http` or `https` URL that gets a JSON POST (`source`, `job`, `event`, `ok`, `message`, `startedAt`; no figures or secrets) about a scheduled job: when it starts failing (`failed`), every 24 h while it still fails (`still_failing`) and once when it recovers (`recovered`). A URL with a user name or password in it isn't accepted (nothing is sent): use one with a token in its path or query, as ntfy, Gotify and Discord do. A restart clears the alert state, so a job that recovered posts no `recovered`, and one still failing posts `failed` again | _(none — off)_ |

`.env.example` lists the rest, such as `TZ` and `LEDGR_BACKUP_DIR`.

## Deployment

### Docker (production)

The `Dockerfile` builds a small Alpine image with the standalone app, its migrations and a non-root user. `docker-entrypoint.sh` runs pending migrations before it starts the server.

```bash
docker compose up -d --build
docker compose logs -f ledgr
docker compose restart ledgr
```

- It listens on port **3000**. The sample compose files publish it on `127.0.0.1` only.
- Its health check calls `/api/health` every 30 seconds.
- `docker-compose.yml` sets a memory limit of **1 GB**.
- For HTTPS, put a reverse proxy (NGINX, Caddy, Traefik, …) in front and set `NEXTAUTH_URL` to your public URL and `AUTH_TRUST_HOST=true`. NGINX's default time limits are fine. If your proxy holds an answer back until it is complete, or limits a request's total time, let it pass answers on as they arrive and allow at least 10 minutes: a long Simulation can take several.
- **SQLite:** the `ledgr_data` volume keeps the database file across restarts. **PostgreSQL:** data lives in the PostgreSQL instance, and the `ledgr_data` volume keeps the migrator's pre-upgrade backups.

[OPS](docs/OPS.md) covers backups, monitoring, key rotation and rollback.

### Sign-in

- **Local admin** is the default: an email and password. After 5 attempts from one address, or 10 for one email (from an address that already failed), that address or email waits up to 15 minutes. A sign-in resets both counts.
- **Authentik OIDC** is optional single sign-on. One Authentik group decides who is an admin. The local-admin form stays beside it on purpose, for when Authentik is down or its groups are wrong. Keep at least one local admin with a strong password, and keep it out of everyday use.

### Authentik OIDC setup

1. Create an OAuth2/OIDC application in Authentik for Ledgr.
2. Set the redirect URI to `https://your-domain/api/auth/callback/authentik`.
3. Put the client ID and secret into `AUTH_AUTHENTIK_ID` / `AUTH_AUTHENTIK_SECRET`.
4. Set `AUTH_AUTHENTIK_ISSUER` to the issuer URL.

### Upgrading from v0.12 or older

**Start v0.12.8 once before you upgrade to v0.13.** v0.12.8 converts your data. v0.13 opens only databases and backups that v0.12.8 or a later v0.12 has converted.

1. Back up the database itself ([OPS § Backups](docs/OPS.md#backups)). It is your only way back.
2. Upgrade to **v0.12.8** and start it once. It converts your database and your saved versions when it starts. **Wait until a page opens:** then it is done.
3. Look in the server's log for `saved_version_not_converted`. v0.13 will refuse each saved version it names. Its original is in the backup folder, as a file whose name begins with `saved-version-`.
4. Back up the database again, so you can return to v0.12.8.
5. Upgrade to **v0.13**.

If you are on v0.11.2 or older, start v0.11.3 first; v0.12.8 will tell you so.

**If you skip v0.12.8,** v0.13 stops with a message in the server's log and leaves your data as it was. Go back to the version you were running, or start v0.12.8, and follow the steps above.

**A backup file made by a version older than v0.12.8** can't be restored directly. Start v0.12.8 on an empty database, import the backup there, then upgrade that database to v0.13. Keep a copy of v0.12.8 if you hold old backups you may want to open later.

## Integrations

An admin sets these up in **Settings → Integrations**. No environment variable holds their credentials: what you enter is encrypted with `ENCRYPTION_KEY` before it is stored. Only one budget app (YNAB or Actual) can be active at a time. SimpleFIN, Tiingo and SEC EDGAR run beside either.

- **YNAB (You Need A Budget):** generate a personal access token at [YNAB Developer Settings](https://app.ynab.com/settings/developer), paste it in, and pick a budget. It syncs accounts, categories, monthly summaries and transactions. Category targets and portfolio snapshots can be pushed back.
- **Actual Budget:** syncs the same things. It needs a running [Actual Budget HTTP API](https://github.com/jhonderson/actual-http-api) wrapper in front of your Actual server.
  - Enter the server URL, API key and budget sync ID. Any host you enter is used, LAN addresses and Docker service names (such as `http://actual-http-api:5007`) included. The URL must be `http` or `https` with no user name or password in it.
  - Pin the wrapper to `jhonderson/actual-http-api` 26.10.0 (commit 8ef9a0ca), and move it together with `actual-server` to the same version.
  - The wrapper checks its API key only when `NODE_ENV=production` (its Docker image sets it).
  - Set the wrapper's `TZ` to the household's time zone: it reads the dates Ledgr sends as its own local dates.
- **SimpleFIN Bridge:** read-only daily balances, holdings and investment transactions for each linked account. A SimpleFIN account linked to a mortgage feeds that loan's balance; while it does, budget pulls leave the loan alone.
- **Tiingo:** an API key for end-of-day index prices, used for the benchmark comparisons.
- **SEC EDGAR:** fund facts (expense ratios and share classes) from public filings. SEC requires a contact in every request, so the email address you enter is sent to SEC with each one. It is stored encrypted and never logged.
- **Tax data updates:** optional, and off unless you turn it on (onboarding offers it). Once a week Ledgr checks this project's signed tax-data release on GitHub: one plain download, with nothing about your household sent. A newer file is verified against a key built into Ledgr and checked, then waits in **Settings → Reference Data** for an admin to apply. Figures you've changed are never touched. `LEDGR_TAX_DATA_SYNC=off` turns it off for the whole server. Behind a proxy, set `NODE_USE_ENV_PROXY=1`.

Every response is checked before anything is written. A rate-limited call waits and tries again. A push never posts a transaction twice, and after each sync Ledgr shows account links that no longer match.

## Security

- **Credentials** are encrypted with AES-256-GCM before they are stored.
- **Outgoing requests.** YNAB, SimpleFIN, Tiingo and SEC requests must be `https` to a public host, checked before sending and again at the address connected. Private, loopback, link-local and single-label hosts are refused. The Actual Budget server URL is used as entered, so only an admin can save or test a budget connection: it can point Ledgr's requests at a host on its network. Redirects stay on the same host for every service, so credentials never reach another one.
- **Sign-in** runs on `next-auth` **5.0.0-beta.32**, a pre-release of Auth.js v5, pinned exactly so an update never arrives unreviewed. A beta gets fixes on its own schedule, and a security fix reaches Ledgr only when the pin is raised in a release. The plan is to move sign-in to [Better Auth](https://www.better-auth.com/), a stable release line, in a release of its own. Until then the pin stays and its advisories are watched (`pnpm audit` runs in CI).

## Development

Ledgr is TypeScript: [Next.js 16](https://nextjs.org/) and [React 19](https://react.dev/), [tRPC 11](https://trpc.io/), [Drizzle ORM](https://orm.drizzle.team/) over SQLite or PostgreSQL 16, [Tailwind CSS 4](https://tailwindcss.com/), [Recharts](https://recharts.org/) and [Zod 4](https://zod.dev/), tested with [Vitest 4](https://vitest.dev/) and [Playwright](https://playwright.dev/).

- [CONTRIBUTING](CONTRIBUTING.md): set up, commands, conventions and tests.
- [RULES](docs/RULES.md): what Ledgr is, what it covers, and the rules every change follows.
- [DESIGN](docs/DESIGN.md): how the app works, from a paycheck to the Retirement headline.
- [DECISIONS](docs/DECISIONS.md): the choices already made.
- [CALCULATIONS](docs/CALCULATIONS.md): every calculation, its source and its tests.

## Contributing

Contributions are welcome. Start with [CONTRIBUTING](CONTRIBUTING.md), and answer the five questions in [RULES § Should we build or fix this?](docs/RULES.md#should-we-build-or-fix-this) in an issue before you send a pull request.

## License

[MIT](LICENSE)
