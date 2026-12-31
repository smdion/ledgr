/**
 * All tables in state versions, by FK tier: inserted tier 0 → 3 (parents first), truncated in
 * one TRUNCATE ... CASCADE. A new table needs only an entry here.
 */

type VersionTableEntry = {
  /** PostgreSQL table name (snake_case). */
  name: string;
  /** FK dependency tier: 0 = no FKs, 1 = depends on tier 0, 2 = depends on tier 1, 3 = depends on tier 2. */
  tier: number;
};

export const VERSION_TABLES: VersionTableEntry[] = [
  // Tier 0 — root tables (no FK dependencies)
  { name: "people", tier: 0 },
  { name: "budget_profiles", tier: 0 },
  { name: "savings_goals", tier: 0 },
  { name: "mortgage_loans", tier: 0 },
  { name: "contribution_limits", tier: 0 },
  { name: "return_rate_table", tier: 0 },
  { name: "tax_brackets", tier: 0 },
  { name: "ltcg_brackets", tier: 0 },
  { name: "irmaa_brackets", tier: 0 },
  { name: "fpl_by_household", tier: 0 },
  { name: "tax_params", tier: 0 },
  { name: "api_connections", tier: 0 },
  { name: "app_settings", tier: 0 },
  // These three stay ahead of "scenarios", which FKs into them: the tier sort is stable, so
  // array order is insert order within a tier, and restore keeps FK checks on.
  { name: "salary_profiles", tier: 0 },
  { name: "contribution_profiles", tier: 0 },
  { name: "retirement_profiles", tier: 0 },
  { name: "scenarios", tier: 0 },
  { name: "asset_class_params", tier: 0 },
  { name: "mc_presets", tier: 0 },
  { name: "portfolio_snapshots", tier: 0 },
  { name: "brokerage_goals", tier: 0 },
  { name: "net_worth_annual", tier: 0 },
  { name: "year_close_records", tier: 0 },
  { name: "performance_history", tier: 0 },
  { name: "annual_performance_before_bridge", tier: 0 },
  { name: "home_improvement_items", tier: 0 },
  { name: "other_asset_items", tier: 0 },
  { name: "historical_notes", tier: 0 },
  { name: "relocation_scenarios", tier: 0 },
  { name: "mc_user_presets", tier: 0 },
  { name: "utility_service", tier: 0 },
  { name: "simplefin_balance_snapshots", tier: 0 },
  { name: "securities", tier: 0 },
  { name: "security_facts", tier: 1 }, // FK into securities (tier 0); user-entered facts can't be re-fetched // no FKs (sample_description snapshot instead)

  // Tier 1 — depends on tier 0
  { name: "jobs", tier: 1 },
  { name: "historical_salaries", tier: 1 },
  { name: "savings_monthly", tier: 1 },
  { name: "savings_planned_transactions", tier: 1 },
  { name: "savings_allocation_overrides", tier: 1 },
  { name: "savings_goal_profile_allocations", tier: 1 },
  { name: "self_loans", tier: 1 },
  { name: "performance_accounts", tier: 1 },
  { name: "mortgage_what_if_scenarios", tier: 1 },
  { name: "mortgage_extra_payments", tier: 1 },
  { name: "debts", tier: 1 }, // FK owner_person_id → people (tier 0)
  { name: "retirement_settings", tier: 1 },
  // FKs both people (tier 0) and retirement_profiles (tier 0, ordered above).
  { name: "retirement_profile_people", tier: 1 },
  { name: "retirement_salary_overrides", tier: 1 },
  { name: "retirement_budget_changes", tier: 1 }, // FK retirement_profiles (tier 0)
  { name: "projection_overrides", tier: 1 },
  { name: "asset_class_correlations", tier: 1 },
  { name: "asset_class_buckets", tier: 1 }, // FK into asset_class_params
  { name: "glide_path_allocations", tier: 1 },
  // FKs retirement_profiles (tier 0) and asset_class_params (tier 0).
  { name: "retirement_profile_glide_paths", tier: 1 },
  { name: "brokerage_planned_transactions", tier: 1 },
  { name: "annual_performance", tier: 1 },
  { name: "property_taxes", tier: 1 },
  { name: "utility_reading", tier: 1 },

  // Tier 2 — depends on tier 1
  { name: "paycheck_deductions", tier: 2 },
  { name: "paycheck_earnings", tier: 2 }, // FK into jobs (tier 1)
  { name: "contribution_accounts", tier: 2 },
  { name: "portfolio_accounts", tier: 2 },
  { name: "account_performance", tier: 2 },
  { name: "mc_preset_glide_paths", tier: 2 },
  { name: "savings_planned_tx_settlements", tier: 2 },
  { name: "budget_income_adjustments", tier: 2 },
  { name: "account_basis", tier: 2 }, // FKs into performance_accounts (tier 1) + people (tier 0)
  { name: "savings_goal_category_links", tier: 2 }, // FK into savings_goals (tier 0)
  { name: "simplefin_accounts", tier: 2 }, // FKs into performance_accounts (tier 1) + mortgage_loans
  { name: "holding_periods", tier: 2 }, // FK into performance_accounts (tier 1)

  // Tier 3 — depends on tier 2
  // SimpleFIN history can't be re-fetched after 90 days, so it's versioned and backed up.
  { name: "simplefin_account_balances", tier: 3 }, // FK into simplefin_accounts (tier 2)
  { name: "holding_observations", tier: 3 }, // FKs into simplefin_accounts (tier 2), performance_accounts (tier 1), securities (tier 0)
  { name: "investment_transactions", tier: 3 }, // FK into simplefin_accounts (tier 2)
  { name: "budget_items", tier: 3 }, // FK into contribution_accounts (tier 2)
  { name: "holding_period_weights", tier: 3 }, // FKs into holding_periods (tier 2), securities (tier 0)

  // Tier 4 — depends on tier 3
  { name: "budget_item_category_links", tier: 4 }, // FK into budget_items (tier 3)
];

// Validate tier ordering: entries must be grouped by ascending tier. The
// migrator (db-migrate.ts) imports this too, so a mis-tiered entry stops it
// at load, before it touches the database.
(() => {
  let maxTier = -1;
  for (const entry of VERSION_TABLES) {
    if (entry.tier < maxTier) {
      throw new Error(
        `VERSION_TABLES ordering error: "${entry.name}" (tier ${entry.tier}) appears after tier ${maxTier}. ` +
          `Tables must be grouped by ascending tier.`,
      );
    }
    maxTier = Math.max(maxTier, entry.tier);
  }
})();

/** All table names in insert order (tier 0 → 1 → 2 → 3). */
export const VERSION_TABLE_NAMES = VERSION_TABLES.map((t) => t.name);

/**
 * PostgreSQL: the first statement of a transaction that reads every versioned table from one
 * snapshot. A snapshot opened before a restore's TRUNCATE commits reads the tables as empty, and
 * LOCK TABLE, unlike a SELECT, waits for that restore without opening one. A restore locks these
 * tables in this order (`lockTablesForTruncate`), so the first one holds it off, with no deadlock.
 * ACCESS SHARE is a plain read's lock: no save waits for it.
 */
export const LOCK_OUT_RESTORE_SQL = `LOCK TABLE "${VERSION_TABLE_NAMES[0]!}" IN ACCESS SHARE MODE`;

/** Versioned, but never shown in a version preview: it holds credentials. */
export const VERSION_PREVIEW_WITHHELD_TABLES = ["api_connections"];

/** How many of a backup's tables a restore or import takes from it. */
export function tablesTakenCount(tables: Record<string, unknown>): number {
  return VERSION_TABLE_NAMES.filter((n) => n in tables).length;
}

/** Excluded from versioning (sign-ins, audit/version tables, ephemeral caches). */
export const EXCLUDED_TABLES = [
  "local_admins", // who can sign in: a restore never changes it
  "change_log",
  "state_versions",
  "state_version_tables",
  "budget_api_cache",
  "projection_cache", // derived-from-inputs cache; rebuilt on demand, never user data
  "sync_request_log", // outbound-request quota ledger; operational, pruned after 30 days
  "sec_filing_cache", // normalised SEC filings by accession; re-fetchable
  "market_closes", // Tiingo daily closes; re-fetchable
  "tax_data_updates", // fetched community tax-data files + admin decisions; not household data
];

/** Every table Ledgr knows, versioned then excluded: the Data Browser's list. */
export const KNOWN_TABLE_NAMES = [...VERSION_TABLE_NAMES, ...EXCLUDED_TABLES];
