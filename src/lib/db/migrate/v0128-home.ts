/** The home tag, live and on restore: the home's values move off its loan to the home's own row, and
 *  the budget-app link that fed them follows. The next tag's SQL drops the loan's columns, so every
 *  loan's values are first copied to a table that nothing reads. */
// No import from migration-converters.ts, which registers this one.
import {
  asBool,
  isEmpty,
  isRow,
  jsonArray,
  type Row,
  type Update,
} from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

export const HOME_TAG = "0026_v0128_home";
/** @internal The tag that drops the loan's columns (tests import it; knip --production). */
export const DROP_LOAN_HOME_VALUES_TAG = "0027_v0128_drop_loan_home_values";

const LOANS = "mortgage_loans";
const HOMES = "homes";
const KEPT = "loan_home_values_before_bridge";
const CONNECTIONS = "api_connections";

/** The loan whose values stood for the home: the active one, else the first (frozen). */
function homeLoan(loans: readonly Row[]): Row | undefined {
  const byId = [...loans].sort((a, b) => Number(a["id"]) - Number(b["id"]));
  return byId.find((l) => asBool(l["is_active"]) === true) ?? byId[0];
}

/** A connection's links with each home value link on the home, or null when it has none. One on any
 *  other loan fed a value no page read, so it goes. */
function homeLinks(connection: Row, homeLoanId: unknown) {
  const links = jsonArray(connection["account_mappings"]) ?? [];
  const isHomeValue = (m: unknown): m is Row =>
    isRow(m) && m["loanMapType"] === "propertyValue";
  if (!links.some(isHomeValue)) return null;
  const next = links.flatMap((m) => {
    if (!isHomeValue(m)) return [m];
    const { loanId, loanMapType: _kind, ...link } = m;
    if (isEmpty(homeLoanId) || Number(loanId) !== Number(homeLoanId)) return [];
    return [{ ...link, localId: "home", localName: "Home Value" }];
  });
  return { next, removed: links.length - next.length };
}

// Gated by structure: once the columns are gone no home is made, and a link names a loan's home
// value only until it is converted.
export const HOME_CONVERTER = {
  tables: [LOANS, HOMES, KEPT, CONNECTIONS],
  runs: "afterSql",
  rowCounts: { grows: [HOMES, KEPT] },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const loans = rowsOf(tables, LOANS);
    const loan = homeLoan(loans);
    const hasRun = [HOMES, KEPT].some((t) => rowsOf(tables, t).length > 0);
    const valued = hasRun
      ? []
      : loans.filter((l) => !isEmpty(l["property_value_purchase"]));
    const home = valued.find((l) => l === loan);

    const updates: Update[] = [];
    let moved = 0;
    let removed = 0;
    for (const connection of rowsOf(tables, CONNECTIONS)) {
      const links = homeLinks(connection, loan?.["id"]);
      if (!links) continue;
      updates.push({
        table: CONNECTIONS,
        id: Number(connection["id"]),
        set: { account_mappings: links.next },
      });
      moved++;
      removed += links.removed;
    }

    return {
      updates,
      inserts: [
        ...(home
          ? [
              {
                table: HOMES,
                row: {
                  purchase_price: home["property_value_purchase"],
                  estimated_value: home["property_value_estimated"] ?? null,
                },
              },
            ]
          : []),
        ...valued.map((l) => ({
          table: KEPT,
          row: {
            loan_id: l["id"],
            property_value_purchase: l["property_value_purchase"],
            property_value_estimated: l["property_value_estimated"] ?? null,
            use_purchase_or_estimated:
              l["use_purchase_or_estimated"] ?? "purchase",
          },
        })),
      ],
      notes: [
        `home: ${home ? "made from its loan" : "none made"}; ${moved} budget-app connections relinked, ${removed} links to an unread loan value removed`,
      ],
    };
  },
} as const;
