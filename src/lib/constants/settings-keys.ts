/** Keys for usePersistedSetting / usePersistedToggle, stored in localStorage (instant reads)
 *  and the app_settings table (persistence); a non-admin's view choice stays in `view:<key>`.
 *  Every persisted setting's key goes here. */

// ── Budget ──────────────────────────────────────────────────────────
/** The active budget column, saved on Budget (`budget.setActiveColumn`). */
export const SK_BUDGET_ACTIVE_COLUMN = "budget_active_column";
export const SK_BUDGET_NAME_COL_WIDTH = "budget_name_col_width";

// ── Contribution Profile ────────────────────────────────────────────
export const SK_ACTIVE_CONTRIB_PROFILE_ID = "active_contrib_profile_id";

// ── Salary Profile ──────────────────────────────────────────────────
export const SK_ACTIVE_SALARY_PROFILE_ID = "active_salary_profile_id";

// ── Retirement Profile ──────────────────────────────────────────────
/** The globally active Retirement Profile: useEffectiveProfileId's last tier (Plan's choice →
 *  local selection → this). Required: without it a household with no active Plan gets no
 *  profile and a blank retirement page. */
export const SK_ACTIVE_RETIREMENT_PROFILE_ID = "active_retirement_profile_id";
/** The Plan last applied (scenarios.id) — only so the header can offer
 *  "Update ‹Plan›" after a profile changes; which Plan is in use is derived
 *  from the active profiles, never read from here. */
export const SK_LAST_APPLIED_PLAN_ID = "last_applied_plan_id";

// ── Retirement ──────────────────────────────────────────────────────
export const SK_RETIREMENT_SIMULATION_AUTOLOAD =
  "retirement_simulation_autoload";
export const SK_RETIREMENT_MC_AUTOLOAD = "retirement_mc_autoload";
export const SK_RETIREMENT_COASTFIRE_SIMULATION_AUTOLOAD =
  "retirement_coastfire_mc_autoload";
export const SK_RETIREMENT_COMPARISON_EXPANDED =
  "retirement_comparison_expanded";
/** The snapshot the Retirement page's runs start from (a row id); unset = the latest. */
export const SK_RETIREMENT_SNAPSHOT_ID = "retirement_snapshot_id";
/** Yearly growth of IRS contribution limits in projections (fraction, e.g. 0.02); unset → the
 *  plan's inflation. Editable in Settings → Reference Data → IRS Limits. */
export const SK_IRS_LIMIT_GROWTH_RATE = "irs_limit_growth_rate";

// ── Savings ─────────────────────────────────────────────────────────
/** The fixed dollars Portfolio brokerage saving rises by each year in projections. Saved on the
 *  Brokerage page (`brokerage.setContributionIncrease`). */
export const SK_BROKERAGE_CONTRIBUTION_INCREASE =
  "brokerage_contribution_increase";
export const SK_EFUND_BUDGET_COLUMN = "efund_budget_column";
export const SK_SAVINGS_PROJECTION_YEARS = "savings_projection_years";
/** The years the Savings page projects when none are chosen. */
export const DEFAULT_SAVINGS_PROJECTION_YEARS = 3;

// ── Paycheck ────────────────────────────────────────────────────────
export const SK_PAYCHECK_TAX_YEAR = "paycheck_tax_year";
/** Dollars below the Roth IRA phase-out start "direct contribution OK" needs; unset = the range's width. */
export const SK_ROTH_IRA_DIRECT_MARGIN = "roth_ira_direct_margin";
/** The filing status on this year's tax return (MFJ / Single / HOH); unset = the active Retirement Profile's. */
export const SK_TAX_FILING_STATUS = "tax_filing_status";
/** "fromW4": the upgrade filled tax_filing_status from a W-4, not yet confirmed; "settled" or unset: nothing to confirm. */
export const SK_TAX_FILING_STATUS_UPGRADE = "tax_filing_status_upgrade";
/** The person id who files a one-person return (Single / HOH / QSS); unset or naming nobody = the primary person. */
export const SK_TAX_RETURN_FILER = "tax_return_filer_person_id";
/** The birth year of each child on the return (childBirthYearsSchema): [] is no children, unset is not entered. */
export const SK_CHILD_BIRTH_YEARS = "child_birth_years";
/** Dollars of HSA cash to keep uninvested; unset = the year's HDHP minimum deductible for the coverage. */
export const SK_HSA_CASH_BUFFER = "hsa_cash_buffer";

/** The table the admin's Data Browser shows; unset = none picked. */
export const SK_DATA_BROWSER_TABLE = "data_browser_table";

// ── Dashboard Cards ─────────────────────────────────────────────────
export const SK_HIGH_INCOME_THRESHOLD = "high_income_threshold";
export const SK_SAVINGS_RATE_THRESHOLDS = "savings_rate_thresholds";
/** "auto" | "include" | "exclude" — employer match in savings rates and contribution totals. */
export const SK_SAVINGS_RATE_MATCH = "savings_rate_match";
/** Portfolio (non-retirement) money in savings rates and contribution totals. */
export const SK_SAVINGS_RATE_INCLUDE_PORTFOLIO =
  "savings_rate_include_portfolio";

// ── Milestones ──────────────────────────────────────────────────────
/** The household's own milestone goals (validated: customGoalsSchema). */
export const SK_MILESTONE_CUSTOM_GOALS = "milestone_custom_goals";
/** Ticked milestone checklist items (validated: milestoneChecklistSchema). */
export const SK_MILESTONE_CHECKLIST = "milestone_checklist";
/** When each milestone was first reached (lib/pure/advice/milestone-first-reached.ts). */
export const SK_MILESTONE_FIRST_REACHED = "milestone_first_reached";
/** "moneyGuy" | "fidelity" — which income-multiple checkpoints to follow. */
export const SK_MILESTONE_CHECKPOINT_SOURCE = "milestone_checkpoint_source";
/** Dismissed/snoozed recommendations (validated: dismissalsSchema). */
export const SK_RECOMMENDATION_DISMISSALS = "recommendation_dismissals";
/** "moneyGuy" | "personalFinance" — which savings-rate rule to follow. */
export const SK_MILESTONE_SAVINGS_TARGET_SOURCE =
  "milestone_savings_target_source";

// ── Settings Page ───────────────────────────────────────────────────
export const SK_SETTINGS_ACTIVE_TAB = "settings_active_tab";
export const SK_SETTINGS_TAX_DATA_SECTION = "settings_tax_data_section";
export const SK_SETTINGS_TAX_DATA_YEAR = "settings_tax_data_year";
export const SK_SETTINGS_ACCESS_CONTROL_SECTION =
  "settings_access_control_section";
export const SK_SETTINGS_INTEGRATIONS_SECTION = "settings_integrations_section";
export const SK_SETTINGS_GENERAL_SECTION = "settings_general_section";
export const SK_SETTINGS_DEBUG_SECTION = "settings_debug_section";

// ── Debug ───────────────────────────────────────────────────────────
export const SK_DIAG_MODE = "diag_mode";

// ── Household ───────────────────────────────────────────────────────
/** IANA time zone the server's date math runs in (e.g. "America/Chicago"). */
export const SK_HOUSEHOLD_TIMEZONE = "household_timezone";

/** Community tax-data updates on (true) or off. Unset = off: existing
 *  installs opt in; onboarding offers it to new ones. */
export const SK_TAX_DATA_SYNC_ENABLED = "tax_data_sync_enabled";
/** The last community tax-data check: `{ at, result, detail? }`. */
export const SK_TAX_DATA_LAST_CHECK = "tax_data_last_check";

/** Onboarding finished (true), or the first-admin gate is open (false): first-run.ts. */
export const SK_ONBOARDING_COMPLETED = "onboarding_completed";

/** Custom Simulation return clamps: { returnClampMin, returnClampMax }. */
export const SK_SIMULATION_CUSTOM_CLAMP_BOUNDS = "mc_custom_clamp_bounds";
/** The Simulation centres its trials on the growth rate table (true), or draws from the glide
 *  path's own returns. Unset = off. */
export const SK_SIMULATION_CENTRE_ON_RATE_TABLE =
  "simulation_centre_on_rate_table";
/** The Trials and Tax Mode every Simulation runs on: `{ numTrials?, taxMode? }` (run-settings.ts). */
export const SK_SIMULATION_RUN_SETTINGS = "simulation_run_settings";

// ── Chat (shapes and defaults: server/data/chat-settings.ts) ────────
/** Every chat key's start. Only an admin writes them, but for the usage count, so a
 *  non-admin's restore keeps today's (installation-rows.ts). A key anyone can set
 *  takes another prefix. */
export const CHAT_SETTINGS_PREFIX = "chat_";
export const SK_CHAT_ENABLED = "chat_enabled";
/** The model in use, the models allowed and the effort: written only by
 *  the chat router, which checks them against each other. */
export const SK_CHAT_MODEL = "chat_model";
export const SK_CHAT_ALLOWED_MODELS = "chat_allowed_models";
export const SK_CHAT_EFFORT = "chat_effort";
export const SK_CHAT_DAILY_QUESTION_CAP = "chat_daily_question_cap";
export const SK_CHAT_TOOL_CALL_CAP = "chat_tool_call_cap";
/** Today's question count per person (server/data/chat-usage.ts); never listed. */
export const SK_CHAT_USAGE = "chat_usage";

// ── Reset ───────────────────────────────────────────────────────────

/** app_settings keys describing the household's data (row ids, derived history, sync state),
 *  which "reset all data" clears with the tables; setup keys stay. */
export const DATA_SETTING_KEYS: readonly string[] = [
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_ACTIVE_SALARY_PROFILE_ID,
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_LAST_APPLIED_PLAN_ID,
  SK_RETIREMENT_SNAPSHOT_ID,
  SK_TAX_RETURN_FILER,
  SK_CHILD_BIRTH_YEARS,
  SK_MILESTONE_FIRST_REACHED,
  SK_MILESTONE_CHECKLIST,
  SK_MILESTONE_CUSTOM_GOALS,
  SK_RECOMMENDATION_DISMISSALS,
  "mc_asset_class_overrides", // asset-class ids, emptied with the classes
  "active_budget_api",
  "current_other_liabilities",
  "performance_last_updated",
  "basis_last_updated",
  "simplefin_fill_ledger",
  "simplefin_investments_first_synced_at",
  "simplefin_investments_synced_at",
  "simplefin_last_error",
  "simplefin_partial_sync_state",
];
