/**
 * An invented household for the home tag, held by the restore step and the real migrator on SQLite
 * and PostgreSQL to one list: a first loan, its refinance and a paid-off one, each with home
 * values, and a budget app feeding them.
 */
import { HOME_TAG } from "@/lib/db/migrate/v0128-home";
import { jsonArray } from "@/lib/db/migrate/converter-rows";

type Row = Record<string, unknown>;

export const TAG = HOME_TAG;

export const loan = (
  id: number,
  isActive: boolean,
  purchase: string,
  estimated: string | null,
) => ({
  id,
  name: `Example loan ${id}`,
  is_active: isActive,
  principal_and_interest: "1500.00",
  interest_rate: "0.050000",
  term_years: 30,
  original_loan_amount: "280000.00",
  first_payment_date: "2020-01-01",
  property_value_purchase: purchase,
  property_value_estimated: estimated,
  use_purchase_or_estimated: "purchase",
});

const link = (remoteAccountId: string, rest: Row) => ({
  localName: "Example link",
  remoteAccountId,
  syncDirection: "pull",
  ...rest,
});
export const homeValueLink = (loanId: number, remote: string) =>
  link(remote, {
    localId: `mortgage:${loanId}:propertyValue`,
    loanId,
    loanMapType: "propertyValue",
  });
const CASH = link("r-cash", { localId: "cash" });
const BALANCE = link("r-loan", {
  localId: "mortgage:802:loanBalance",
  loanId: 802,
  loanMapType: "loanBalance",
});

export const connection = (id: number, service: string, links: Row[]) => ({
  id,
  service,
  config: "{}",
  account_mappings: JSON.stringify(links),
});

export const BEFORE: Record<string, Row[]> = {
  mortgage_loans: [
    loan(801, false, "300000.00", "310000.00"),
    loan(802, true, "400000.00", "500000.00"),
    loan(803, false, "90000.00", null),
  ],
  api_connections: [
    connection(811, "ynab", [
      CASH,
      homeValueLink(802, "r-home"),
      homeValueLink(801, "r-old"),
      BALANCE,
    ]),
    connection(812, "actual", [CASH]),
  ],
};

/** The home, the kept copies and the links, as compared: amounts as numbers. */
export const shown = (tables: Readonly<Record<string, readonly unknown[]>>) => {
  const rows = (table: string) => (tables[table] ?? []) as Row[];
  const amount = (v: unknown) =>
    v === null || v === undefined ? null : Number(v);
  return {
    homes: rows("homes").map((h) => [
      amount(h["purchase_price"]),
      amount(h["estimated_value"]),
    ]),
    kept: rows("loan_home_values_before_bridge")
      .map((k) => [
        Number(k["loan_id"]),
        amount(k["property_value_purchase"]),
        amount(k["property_value_estimated"]),
        k["use_purchase_or_estimated"],
      ])
      .sort(([a], [b]) => Number(a) - Number(b)),
    links: Object.fromEntries(
      rows("api_connections").map((c) => [
        c["service"],
        jsonArray(c["account_mappings"]),
      ]),
    ),
  };
};

export const AFTER = {
  homes: [[400_000, 500_000]],
  kept: [
    [801, 300_000, 310_000, "purchase"],
    [802, 400_000, 500_000, "purchase"],
    [803, 90_000, null, "purchase"],
  ],
  links: {
    ynab: [
      CASH,
      link("r-home", { localId: "home", localName: "Home Value" }),
      BALANCE,
    ],
    actual: [CASH],
  },
};
