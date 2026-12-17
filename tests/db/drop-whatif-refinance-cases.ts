/**
 * Invented rows for the what-if refinance tag's migrator tests (SQLite and PostgreSQL): an install
 * at the tag before it holding one saved what-if with a refinance rate and term, and what the tag
 * leaves.
 */
export const TAG = "0044_v0113_drop_whatif_refinance";

/** The table whose columns the tag drops. */
export const TABLE = "mortgage_what_if_scenarios";

/** One saved what-if, with no loan, as the install before the tag holds it. */
export const WHATIF = {
  id: 7,
  label: "Example what-if",
  extra_monthly_principal: "250.00",
  extra_one_time_payment: "1000.00",
  refinance_rate: "0.055000",
  refinance_term: 20,
  sort_order: 3,
};

/** The columns the tag drops. */
export const DROPPED_COLUMNS = ["refinance_rate", "refinance_term"];

/** The columns the table keeps, in table order. */
export const KEPT_COLUMNS = [
  "id",
  "loan_id",
  "label",
  "extra_monthly_principal",
  "extra_one_time_payment",
  "sort_order",
];

/** The what-if row as the tag leaves it. */
export const KEPT_ROW = {
  id: 7,
  loan_id: null,
  label: "Example what-if",
  extra_monthly_principal: "250.00",
  extra_one_time_payment: "1000.00",
  sort_order: 3,
};

/** The insert of the what-if row, in a dialect's placeholders. */
export function insertWhatIf(dialect: "sqlite" | "pg") {
  const columns = Object.keys(WHATIF);
  const marks = columns.map((_, i) => (dialect === "pg" ? `$${i + 1}` : "?"));
  return {
    sql: `INSERT INTO ${TABLE} (${columns.join(", ")}) VALUES (${marks.join(", ")})`,
    params: Object.values(WHATIF),
  };
}
