// AUTO-GENERATED from ../pg/ by scripts/gen-sqlite-schema.ts — do not edit.
// Part of the Drizzle schema (SQLite) — types shared by the tables; see schema-pg.ts.

/** One date-ranged rule directing an extra paycheck to one or more savings goals. */
export type ExtraPaycheckRule = {
  /** "YYYY-MM" — first month this rule applies (inclusive). */
  from: string;
  /** "YYYY-MM" — last month this rule applies (inclusive), or null for open-ended. */
  to: string | null;
  /** How to split the check across goals; pct values must sum to 100. */
  splits: { goalId: number; pct: number }[];
};

/** A one-time per-month override that takes precedence over the matching rule. */
export type ExtraPaycheckOverride = {
  /** "YYYY-MM" — the specific extra-paycheck month this override applies to. */
  month: string;
  /** Override splits; pct values must sum to 100. */
  splits: { goalId: number; pct: number }[];
};

/** Per-year growth entry for projecting future extra-paycheck net pay. */
export type YearlyGrowthEntry = { type: "pct" | "dollar"; value: number };

/** Top-level shape of a Salary Profile entry's `extraPaycheckRouting` (salaryEntrySchema). */
export type ExtraPaycheckRoutingData = {
  rules: ExtraPaycheckRule[];
  overrides?: ExtraPaycheckOverride[];
  /**
   * Per-year growth keyed by year ("2027"): pct = % increase (3 = 3%); dollar = a one-time
   * bump compounding into later years. Missing years grow 0%.
   */
  yearlyGrowth?: Record<string, YearlyGrowthEntry>;
  /**
   * false = "Budget" mode: the extra paycheck stays regular income, but `rules` are kept so
   * routing can resume. Absent/true = route to savings goals per rules/overrides.
   */
  enabled?: boolean;
};
