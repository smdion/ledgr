# Ledgr — Operations

How Ledgr is installed, deployed, backed up and released, in generic terms. Hosts, addresses, credentials and SSH details belong in your own deployment notes, never in this file.

## Install

The supported install is the Docker image with the sample compose file (README § Quick Start). SQLite is the default and needs no database server; PostgreSQL is equally supported (`docker-compose.postgres.yml`, `DATABASE_URL`).

1. Copy `.env.example` to `.env` and set `NEXTAUTH_SECRET`, `CRON_SECRET` and `ENCRYPTION_KEY` (README § Generate secrets).
2. `docker compose up -d`. On every start, `docker-entrypoint.sh` runs `db-migrate.ts`: a pre-upgrade backup, then pending migrations, then the reference-data seed, then the server.
3. Check `GET /api/health` reports `ok` and the expected version.
4. Put a reverse proxy in front for HTTPS and set `NEXTAUTH_URL` and `AUTH_TRUST_HOST=true` (README § Deployment).
5. A public `DEMO_ONLY` server needs that proxy to supply the client's address (`TRUSTED_PROXY_HEADER`, README): every visitor shares the demo session, so the rate limits key visitors by address, and with `none` they all share one bucket (5 demo profile activations a minute between them).
6. The Simulation runs its trials on one worker thread per CPU the container can use, at most 8 (`SIMULATION_MAX_WORKERS`). A CPU limit on the container (compose `cpus: 2`) sets that count. The log's `mc_pool_size` line shows it after the first Simulation. Each worker holds its own copy of the engine, about 150 MB once it has run. A worker idle for 15 minutes stops (`SIMULATION_WORKER_IDLE_MS`), and the next Simulation starts it again.

## Deploy gate

A version is deployed before it is released, so a deploy problem is fixed on the version branch without using up a version number. Before `pnpm run deploy X.Y.Z` (with `run`: pnpm's built-in `pnpm deploy` is a different command):

- `package.json` holds the version being deployed (`deploy.sh` refuses a mismatch, or a dirty tree, unless `--force`).
- CI is green for the commit being deployed. `deploy.sh` checks before it builds (`scripts/ci-gate.ts`, through `gh`): the newest push run of `ci.yml` for HEAD's exact commit must have completed with success, with every job that commit's `ci.yml` defines (`ci` and `PostgreSQL`) run and green. Push runs only, since a release deploys from its `v*` push. The jobs run in parallel and `ci` needs all of them; the image build and the compose boot test (which signs in through the first-run wizard) run on every pull request and `v*` push, and on a push to `main` when the image's inputs changed (`scripts/ci-changes.sh`). A push that changes only docs, compared with its newest ancestor that has a green push run, skips the heavy steps; every job still runs and reports, and `docs:verify` still checks it. No run yet, a run still going, a red or skipped job, or `gh` not signed in: it refuses. `--skip-ci-gate` (not `--force`) deploys anyway after a printed warning; `--dry-run` runs the version, CI and clean-tree checks and stops before touching the host.
- If the release has a migration: it was tried against a copy of production data, and a database dump was taken (§ Backups).

`pnpm run deploy X.Y.Z` (`scripts/deploy.sh`, configured by a gitignored `.env.deploy`) builds the image on the host, restarts the demo container first and stops if it isn't healthy, then restarts production and checks `/api/health` reports the new version. It is safe to re-run with the same version. After it, check both containers' logs for the migration events and for errors, and smoke-test production.

## Backups

- **On startup** the migrator writes a JSON backup before applying any migration, in the data volume (`/app/data`, or `LEDGR_BACKUP_DIR`).
- **A backup or a saved version from before v0.12.8** is refused, with nothing changed. Start v0.12.8 on an empty database, import the backup there, then upgrade that database. A saved version is in the older form only if v0.12.8 couldn't convert it: its log says `saved_version_not_converted`, and the original is in the backup folder (`saved-version-<id>-<when it was saved>-<its schema version>.json`).
- **On demand:** the Versions page exports and imports backups; `pnpm backup:export` / `pnpm backup:import` do the same headless (`--dry-run` to check an import first). They and `pnpm db:migrate` read `.env` from the working directory (a variable already set wins). An export stops, writing nothing, when the database isn't on the checkout's version: the file would be labelled with the wrong one. It fails, naming the table, when a table can't be read; backup files are written owner-only (`0600`).
- **In a container:** the image has no `pnpm` or scripts, so export from the Versions page (or run `pnpm backup:export` from a checkout pointed at the same database).
- **Keep `ENCRYPTION_KEY` with the backups.** A backup holds the integration credentials encrypted under the key in use when it was made; restored under another key, they don't decrypt and each integration must be set up again.
- **Onto a new server:** a backup brings no sign-ins. Without Authentik, create the first admin with the setup code (README), then import. With Authentik, whoever is in the Admin group (`ledgr-admin` until a setting names another) is an admin. If your group has another name and nobody is, unset `AUTH_AUTHENTIK_ISSUER`, restart, create a local admin with the setup code, put the issuer back, and name your group in Settings → Access Control.
- **Off-site:** `scripts/encrypted-backup.sh` encrypts an export at rest and can copy it elsewhere; run it from the host's scheduler.
- **Before a release with a migration:** a full database dump (`pg_dump -Fc` on PostgreSQL, a copy of the database file on SQLite), checked to list its tables. It is the primary rollback.

## Rotating `ENCRYPTION_KEY`

`pnpm encryption:rotate` (`scripts/rotate-encryption-key.ts`) re-encrypts every stored integration credential, in `api_connections` and in the stored versions, under a new key, in one transaction: none of it lands unless all of it does. It reads the old key from `ENCRYPTION_KEY`, the new one from `ENCRYPTION_KEY_NEW`, and the database from `DATABASE_URL` or `SQLITE_PATH` (the environment or `.env`).

1. Stop Ledgr, so nothing writes a credential under the old key while the tool runs.
2. Generate the new key (`openssl rand -base64 32`) and dry-run: `ENCRYPTION_KEY_NEW=<new key> pnpm encryption:rotate --dry-run`. It prints what it would re-encrypt and changes nothing.
3. Run it: `ENCRYPTION_KEY_NEW=<new key> pnpm encryption:rotate`. A credential that decrypts with neither key stops it with nothing changed; a re-run after an interrupted one finishes a mixed state. An unencrypted credential stops it too, with nothing changed: start Ledgr once with `ENCRYPTION_KEY` so its migration encrypts every one, then rotate.
4. Set `ENCRYPTION_KEY` to the new key in `.env`.
5. Start Ledgr and check an integration still connects.

On a Docker install (§ Backups: the image has no `pnpm`), stop the container. Run the tool from a checkout of the same version (`pnpm install` there) against the same database: `DATABASE_URL` for PostgreSQL, or `SQLITE_PATH` pointing at the database file in the data volume. With no checkout, change the key without the tool: set the new `ENCRYPTION_KEY`, start Ledgr, and enter each bank and budget key again in Settings → Integrations. Backup files made before the rotation still hold credentials under the old key: keep the old key with them (§ Backups).

## Monitoring

- `GET /api/health` answers `ok` with the version, or `degraded` when the app's server code fails to load; the image's healthcheck calls it.
- `/api/health/detailed` (gated by `CRON_SECRET`) adds pool stats, integration status and each scheduled job's last result.
- `LEDGR_ALERT_WEBHOOK_URL`, if set, gets a JSON POST when a scheduled job starts failing, a reminder every 24 h while it still fails, and one post when it recovers (README § Optional — alerts has the fields). Any service that takes a JSON webhook works.
- Speed logs (JSON lines, `src/lib/perf/`) name procedures by path and never carry an input:
  - `slow_call`: a tRPC call of 1 s or more (info), or 5 s or more (warn). It holds the path, type, time, HTTP batch size, SQL statements, engine runs and Simulation pool time.
  - `page_render`: a server page's shell or page prefetch past the same limits, with the procedures it ran and its totals.
  - `mc_job`: each Simulation pool job, with its queue wait (the hand-off to the worker included) and run time.
  - `event_loop_lag`: a minute whose 99th-percentile event-loop delay is over 200 ms (warn).
  - A procedure that calls another logs its own line too, and its counts include the inner call's. Don't sum nested lines.
  - The counts leave out statements run on a connection of its own: a restore, and building a demo schema.
- The per-page call timer (`scripts/perf/page-calls.ts`) replays each page's on-load queries (`scripts/perf/page-manifest.ts`), cold and warm, and prints medians per page and call. It runs only on a database named `ledgr_realdata_*` or `ledgr_test*`, because some reads write. Its header lists the options.

## Release Process

`package.json`'s version is the single source of truth (baked into the bundle and the image via `APP_VERSION`). Deploy, then release:

1. On the version branch: all checks green, a dated `## [X.Y.Z] - YYYY-MM-DD` CHANGELOG section, the version set in `package.json`. Run `pnpm check:engine-cpu --release` on the timing host: engine speed is checked here, not on each push. It times the last release and this tree in turn in one session and compares the two. On a copy with no git, check the release out inside the tree and add `--base-dir <checkout>`.
2. Dump the database if a migration is pending (§ Backups), then `pnpm run deploy X.Y.Z` (§ Deploy gate).
3. Push the branch and open a pull request into `main`; wait for CI.
4. Merge only with the owner's explicit OK.
5. On `main`, at the merged commit: `pnpm release X.Y.Z --dry-run`, then `pnpm release X.Y.Z` (`scripts/release.sh`). There is no soak wait: green CI on the merged commit is the gate. The script:
   - refuses unless `package.json` is already at X.Y.Z (the bump is a commit in the release PR, step 1);
   - checks the CHANGELOG entry, the docs and the CI gate (`scripts/ci-gate.ts`, as `pnpm run deploy` does);
   - tags `vX.Y.Z` and pushes the tag only (never a branch: `main` takes changes through a PR);
   - creates the GitHub release from the CHANGELOG section.

### Vanguard's return forecasts

Each release checks the Simulation's asset class figures against Vanguard's newest run. Nothing fetches them automatically.

1. Open `https://corporate.vanguard.com/content/corporatesite/us/en/corp/vemo/vemo-return-forecasts.html`. Select 30 years, then Table.
2. Read each class's 50th percentile and median volatility. Read the run's date. `src/lib/config/class-forecasts.ts` gives Vanguard's name for each class.
3. If the run is newer, change the figures and the date in that file and in `reference-data/simulation-presets.json`. A test holds the two equal. Both methodology pages read the first.
4. Add a migration tag with a converter. It moves only a row that holds the last run's figures and names that run as its source. It doesn't check `kind`: every shipped row is compounded.
5. Change `docs/CALCULATIONS.md` SIM-06 and the answer-key cases `sim/SM5`.
6. Give the owner the before and after success rates. The owner signs them before the release.

## Rollback

- **No migration in the release:** retag the previous image as `latest` and restart. `deploy.sh` keeps the current and the previous version's tag and prunes only older tags, dangling images and build cache; old images are also pruned on a schedule, so if it's gone, rebuild that version from its git tag.
- **With a migration:** stop the app, restore the pre-deploy dump, deploy the previous version from its tag, start. Never roll back the image alone: the old code would meet a schema it doesn't know.
- **PostgreSQL, with only the backup Ledgr wrote on start:** that file is JSON, not a database dump. `pg_restore` can't read it, and the Docker image has no tool to restore it while Ledgr is stopped. Do not roll back on it: stay on the new version, and keep the file. Make a `pg_dump -Fc` dump before the next upgrade.
- Never import the backup an older image writes at startup after rolling back with it; use the dump or a Versions-page export.

## Migration squashes

A squash folds a finished release line into one `0000_vN_initial_schema`
baseline, **generated from that line's last release** (a worktree at its
tag) — never from a schema that includes the new release's changes, whose
`ADD COLUMN`s a replay against an existing table would silently skip. The
new release's own migrations stay incremental after the baseline. Rules:

- Carry the baseline's hand-written seed forward (`squash-baseline.test.ts`),
  with every row the squashed converters wrote on a fresh install. Carry no
  other data statement. The seed writes only where no person exists.
- The generated snapshot must equal the old line's last snapshot apart from
  `id`/`prevId`; `drizzle-kit check` and `generate` report no changes.
- Only an install that recorded every migration of the squashed line, by file
  hash, is upgraded (`installState` in `db-migrate.ts`). Any other is
  **refused** before any backup or change. Its message names the way out:
  start the line's last release once, then this one. Shape can't decide: the
  line's last tags can convert data and change no column.
- The upgrade is one transaction. It replays the baseline, skipping what
  already exists, and checks the schema. It then applies the new release's
  migrations strictly and checks again. A failure stops startup with nothing
  changed, the old record included.
- The old line's migration files, snapshots, converters and restore steps go
  in the same change. What stays of it is the hash of each of its migrations
  (`src/lib/db/migrate/bridge-line.json`) and its last tag, because its backups
  carry that label.
- The line in force is v0.12.8's: v0.13 asks for exactly its migrations, the
  last one `0033_v0128_bridge`. So no v0.12 release adds a migration: a wrong
  conversion is repaired in v0.13.x. Keep v0.12.8's image and release for good,
  because old databases and backups need them.
- The release that squashes the line also drops a table or column of its own
  baseline (v0.13.0: `performance_accounts.account_label`). The line's last
  release then refuses the upgraded database instead of replaying its old line
  on it.
- Verify on a restored prod dump, a fresh install from the new chain and one
  from the old chain (`pg_dump -s`, by name, and the rows), both dialects,
  plus a refused older install.
