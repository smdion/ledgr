/**
 * Invented accounts for the limited-account scaling tag, held by the restore step and the real
 * migrator on SQLite and PostgreSQL to one list.
 */
export const TAG = "0016_v0124_limited_account_scaling";

const CASES = [
  // Limited accounts that were to follow pay: they always grew with their limit.
  { id: 201, type: "401k", stored: "scales_with_salary", then: "fixed_amount" },
  { id: 202, type: "403b", stored: "scales_with_salary", then: "fixed_amount" },
  { id: 203, type: "ira", stored: "scales_with_salary", then: "fixed_amount" },
  { id: 204, type: "hsa", stored: "scales_with_salary", then: "fixed_amount" },
  // The other choices on a limited account.
  { id: 205, type: "401k", stored: "fixed_amount", then: "fixed_amount" },
  { id: 206, type: "ira", stored: "fixed_dollars", then: "fixed_dollars" },
  // Brokerage keeps the choice.
  {
    id: 207,
    type: "brokerage",
    stored: "scales_with_salary",
    then: "scales_with_salary",
  },
] as const;

/** The accounts as stored before the tag. */
export const ACCOUNTS = CASES.map(({ id, type, stored }) => ({
  id,
  institution: "Example Bank",
  account_type: type,
  account_label: `Example ${id}`,
  ownership_type: "individual",
  parent_category: "Retirement",
  contribution_scaling: stored,
}));

export const AFTER = CASES.map(({ id, then }) => ({ id, scaling: then }));

/** Stored accounts as AFTER reads them. */
export const scalings = (rows: readonly Record<string, unknown>[]) =>
  rows
    .map((r) => ({ id: Number(r["id"]), scaling: r["contribution_scaling"] }))
    .toSorted((a, b) => a.id - b.id);
