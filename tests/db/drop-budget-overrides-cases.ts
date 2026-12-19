/**
 * Invented rows for the drop tag's migrator tests (SQLite and PostgreSQL):
 * an install at v0.11.2, its per-person rows already copied, the marker set
 * and one change edited since. Beside budget-changes-cases' people and rows.
 */
export const TAG = "0038_v0113_drop_retirement_budget_overrides";

const MARKER_KEY = "retirement_budget_changes_copied";
const OTHER_KEY = "example_setting";

/** The marker tag 0031 wrote, and a setting the tag leaves alone. */
export const SETTINGS = [
  { id: 7, key: MARKER_KEY, value: { tag: "0031_v0112_budget_changes" } },
  { id: 8, key: OTHER_KEY, value: "kept" },
];

/** The household's changes as edited after the copy. */
export const CHANGES = [
  {
    id: 40,
    profile_id: 1,
    projection_year: 2040,
    override_monthly_budget: "4200.00",
  },
  {
    id: 41,
    profile_id: 2,
    projection_year: 2060,
    override_monthly_budget: "2500.00",
  },
];

/** After the tag: no old table, no marker, the changes as they were. */
export const EXPECTED = {
  oldTable: false,
  keys: [OTHER_KEY],
  changes: CHANGES.map((c) => ({
    ...c,
    override_monthly_budget: Number(c.override_monthly_budget),
  })),
};
