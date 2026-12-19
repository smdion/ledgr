/** Rows for the Vanguard returns tag: the six classes as tag 0042 leaves them, as literals, and
 *  invented rows a household could hold. */
export const TAG = "0048_v0113_vanguard_returns";

const UNSOURCED = "Ledgr estimate, unsourced";

type ClassRow = {
  id: number;
  name: string;
  mean_return: string;
  std_dev: string;
  sort_order: number;
  is_active: boolean;
  source: string | null;
  first_year: number | null;
  last_year: number | null;
  kind: string;
};

const row = (
  id: number,
  name: string,
  mean: string,
  stdDev: string,
  rest: Partial<ClassRow> = {},
): ClassRow => ({
  id,
  name,
  mean_return: mean,
  std_dev: stdDev,
  sort_order: id,
  is_active: true,
  source: UNSOURCED,
  first_year: null,
  last_year: null,
  kind: "arithmetic",
  ...rest,
});

/** The class rows as tag 0042 leaves an install that changed nothing. */
export const ledgrRows = (): ClassRow[] => [
  row(1, "US Equities", "0.118547", "0.194034", {
    source:
      "Damodaran, Historical Returns on Stocks, Bonds and Bills (NYU Stern, histretSP), S&P 500 incl. dividends",
    first_year: 1928,
    last_year: 2025,
  }),
  row(2, "International Equities", "0.080000", "0.170000"),
  row(3, "US Bonds", "0.050000", "0.050000"),
  row(4, "International Bonds", "0.045000", "0.050000"),
  row(5, "TIPS", "0.035000", "0.040000"),
  row(6, "Cash", "0.030000", "0.010000"),
];

/** The same install with its own Cash volatility (the label Ledgr wrote still on the row) and a
 *  class it added. */
export const editedRows = (): ClassRow[] => [
  ...ledgrRows().map((r) =>
    r.name === "Cash" ? { ...r, std_dev: "0.020000" } : r,
  ),
  row(7, "Invented Real Estate", "0.070000", "0.180000", { source: null }),
];

/** One insert per row, in either dialect's placeholders. */
export const insertsOf = (
  rows: readonly ClassRow[],
  dialect: "pg" | "sqlite",
) =>
  rows.map((r) => {
    const columns = Object.keys(r);
    const at = columns.map((_, i) => (dialect === "pg" ? `$${i + 1}` : "?"));
    return {
      sql: `INSERT INTO asset_class_params (${columns.join(", ")}) VALUES (${at.join(", ")})`,
      params: Object.values(r).map((v) =>
        typeof v === "boolean" && dialect === "sqlite" ? Number(v) : v,
      ),
    };
  });
