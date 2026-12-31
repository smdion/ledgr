/**
 * The image runs db-migrate.js, the esbuild bundle of db-migrate.ts (built
 * with package.json's build:migrator flags), with no src/, env or Next. Its
 * inputs are db-migrate.ts, the src/ modules it imports, and npm
 * packages that are neither Next nor server-only.
 */
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const script = (
  JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  }
).scripts["build:migrator"]!;
const external = [...script.matchAll(/--external:(\S+)/g)].map((m) => m[1]!);

describe("the migrator bundle", () => {
  it("bundles only its listed src/ modules and no Next code", async () => {
    const { metafile } = await build({
      entryPoints: ["db-migrate.ts"],
      bundle: true,
      platform: "node",
      format: "cjs",
      external,
      write: false,
      metafile: true,
      logLevel: "silent",
    });
    const inputs = Object.keys(metafile.inputs);
    // Sorted on both sides: a moved module keeps its line in this list.
    expect(inputs.filter((f) => !f.includes("node_modules/")).sort()).toEqual(
      [
        "db-migrate.ts",
        "src/lib/db/backup/backup-file.ts",
        "src/lib/db/migrate/converter-rows.ts",
        "src/lib/db/migrate/converter-refusal.ts",
        "src/lib/db/migrate/converter-writes.ts",
        "src/lib/db/migrate/demo-schema-marker.ts",
        "src/lib/db/env-file.ts",
        "src/lib/db/migrate/migration-converters.ts",
        "src/lib/db/migrate/migration-record.ts",
        "src/lib/db/migrate/reference-reconcile-core.ts",
        "src/lib/db/migrate/reference-return-rates.ts",
        "src/lib/db/migrate/shipped-asset-class.ts",
        "src/lib/db/migrate/v0102-match-rate.ts",
        "src/lib/db/migrate/v0102-match-value.ts",
        "src/lib/db/migrate/v0106-retirement-people.ts",
        "src/lib/db/migrate/v0106-budget-amounts.ts",
        "src/lib/db/migrate/v0106-net-pay-snapshot.ts",
        "src/lib/db/migrate/v0106-credentials.ts",
        "src/lib/db/migrate/v0106-mapping-ids.ts",
        "src/lib/db/migrate/v0106-joint-person-ids.ts",
        "src/lib/db/migrate/v0106-cached-months.ts",
        "src/lib/db/migrate/v0106-salary-entries.ts",
        "src/lib/db/migrate/v0110-job-entries.ts",
        "src/lib/db/migrate/v0111-roth-overlay.ts",
        "src/lib/db/migrate/v0111-lump-sum-targets.ts",
        "src/lib/db/migrate/v0112-retirement-one-source.ts",
        "src/lib/db/migrate/v0112-retirement-raise-rate.ts",
        "src/lib/db/migrate/converter-pg.ts",
        "src/lib/db/migrate/v0112-bonus-year.ts",
        "src/lib/db/migrate/v0112-retirement-budget.ts",
        "src/lib/db/migrate/v0112-budget-changes.ts",
        "src/lib/db/migrate/v0113-year-adjustment-budget.ts",
        "src/lib/db/shapes/year-adjustment-budget-entry.ts",
        "src/lib/db/migrate/v0113-sqlite-json-quote.ts",
        "src/lib/db/migrate/v0113-growth-model.ts",
        "src/lib/db/migrate/v0113-retirement-person-values.ts",
        "src/lib/db/migrate/v0113-drop-budget-overrides.ts",
        "src/lib/db/migrate/v0113-one-active-budget-profile.ts",
        "src/lib/db/migrate/v0113-filing-status.ts",
        "src/lib/db/migrate/v0113-more-stocks-mix.ts",
        "src/lib/db/migrate/v0113-asset-class-source.ts",
        "src/lib/db/migrate/sql-row-counts.ts",
        "src/lib/db/migrate/squashed-lines.ts",
        "src/lib/db/migrate/v09-line-migrations.json",
        "src/lib/db/migrate/v0113-drop-preset-tweaks.ts",
        "src/lib/db/migrate/v0114-drops.ts",
        "src/lib/db/migrate/v0114-property-tax-years.ts",
        "src/lib/db/migrate/v0114-correlation-source.ts",
        "src/lib/db/migrate/v0114-return-source.ts",
        "src/lib/db/migrate/v012-intl-history.ts",
        "src/lib/db/migrate/v0122-one-social-security-amount.ts",
        "src/lib/config/social-security.ts",
        "src/lib/db/migrate/v0124-figures-through.ts",
        "src/lib/db/migrate/v0124-limited-account-scaling.ts",
        "src/lib/db/migrate/v0126-portfolio-brokerage-only.ts",
        "src/lib/db/migrate/v0128-home.ts",
        // The performance history converter runs today's totals and tomorrow's.
        "src/lib/db/migrate/v0128-performance-history.ts",
        "src/lib/db/migrate/v0128-history-rows.ts",
        "src/lib/db/migrate/v0128-page-rows.ts",
        "src/lib/db/migrate/v0128-page-lifetimes.ts",
        "src/lib/db/migrate/v0128-page-retirement.ts",
        "src/lib/pure/investments/performance-totals.ts",
        "src/lib/pure/investments/performance-totals-input.ts",
        "src/lib/pure/investments/annual-rollups.ts",
        "src/lib/pure/investments/returns.ts",
        "src/lib/pure/investments/return-capital.ts",
        "src/lib/config/account-types.ts",
        "src/lib/config/account-balance.ts",
        "src/lib/config/display-labels/performance.ts",
        "src/lib/constants.ts",
        "src/lib/utils/numbers.ts",
        "src/lib/utils/assert-never.ts",
        "src/lib/db/migrate/v0128-drops.ts",
        "src/lib/db/migrate/v0128-unread-values.ts",
        "src/lib/db/migrate/v0128-social-security-in-amount.ts",
        "src/lib/db/migrate/v0128-link-directions.ts",
        "src/lib/db/migrate/v0128-one-owner.ts",
        "src/lib/db/migrate/v0128-one-settings-row.ts",
        "src/lib/db/migrate/v0128-active-profiles.ts",
        "src/lib/db/migrate/v0128-changes-by-profile.ts",
        "src/lib/db/migrate/v0128-old-shapes.ts",
        "src/lib/db/migrate/v0128-lump-sum-shape.ts",
        "src/lib/db/migrate/v0128-whole-splits.ts",
        "src/lib/db/migrate/v0128-unused-limits.ts",
        "src/lib/db/migrate/v0128-basis-below-zero.ts",
        "src/lib/db/migrate/v0128-held-values.ts",
        "src/lib/db/migrate/v0128-held-match.ts",
        "src/lib/db/migrate/v0128-held-rates.ts",
        "src/lib/db/migrate/v0128-held-relocation.ts",
        // The app's own readers of the values that tag converts, and what they import.
        "src/lib/db/backup/auto-version-schedule.ts",
        "src/lib/pure/budget/item-amount.ts",
        "src/lib/pure/contributions/contribution-amount.ts",
        "src/lib/pure/contributions/row-pay.ts",
        "src/lib/pure/household/profiles.ts",
        "src/lib/pure/retirement/relocation-amounts.ts",
        "src/lib/pure/retirement/year-adjustment-budget.ts",
        "src/lib/pure/retirement/year-adjustment-gap.ts",
        "src/lib/pure/savings/emergency-fund-mark.ts",
        "src/lib/pure/simulation/inflation-rate.ts",
        "src/lib/pure/tax/tax-multiplier.ts",
        "src/lib/config/app-setting-defaults.ts",
        "src/lib/config/contribution-resolution-labels.ts",
        "src/lib/config/contribution-settings-place.ts",
        "src/lib/config/pay-periods.ts",
        "src/lib/config/profile-tabs.ts",
        "src/lib/utils/ceiling.ts",
        "src/lib/utils/cron.ts",
        "src/lib/utils/calendar-date.ts",
        "src/lib/db/migrate/v0114-converters.ts",
        "src/lib/db/migrate/v0113-fi-rate.ts",
        "src/lib/db/migrate/v0113-published-mixes.ts",
        "src/lib/db/migrate/shipped-built-in-mixes.ts",
        "src/lib/db/migrate/v0113-vanguard-returns.ts",
        "src/lib/db/migrate/v0106-active-fields.ts",
        "src/lib/db/migrate/v0106-performance-category.ts",
        "src/lib/db/migrate/v0106-retired-limits.ts",
        "src/lib/db/migrate/v0106-after-tax-exempt.ts",
        "src/lib/db/migrate/v0106-stored-json.ts",
        "src/lib/db/migrate/frozen-shape.ts",
        "src/lib/db/backup/version-tables.ts",
        "src/lib/utils/match-rate.ts",
        "src/lib/utils/date.ts",
        "src/lib/utils/math.ts",
        "src/lib/pure/tax/stored-year.ts",
        "src/lib/pure/tax/withholding-tables.ts",
        "src/lib/utils/clock.ts",
        "src/lib/utils/time-zone.ts",
        "src/lib/utils/stored-integer.ts",
        "src/lib/crypto-envelope.ts",
        "src/lib/config/budget-apps.ts",
        "src/lib/config/enum-values.ts",
        "src/lib/config/filing-status.ts",
      ].sort(),
    );
    expect(
      inputs.filter((f) => /node_modules\/(next|server-only)\//.test(f)),
    ).toEqual([]);
    // tsx runs db-migrate.ts from other folders (the PostgreSQL migration
    // tests), where the "@/" alias doesn't resolve: its sources import by path.
    expect(
      inputs
        .filter((f) => f.startsWith("src/"))
        .filter((f) => /from "@\//.test(readFileSync(f, "utf8"))),
    ).toEqual([]);
  });
});
