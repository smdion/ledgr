/** The brokerage-only Portfolio money tag, live and on restore: a 401(k), 403(b), IRA or HSA marked
 *  as Portfolio money becomes Retirement money, with every row linked to it. */
// No import from migration-converters.ts, which registers this one.
import { roundToCents } from "../../utils/math";
import { ConverterRefusal } from "./converter-refusal";
import {
  asBool,
  isEmpty,
  isRow,
  jsonObject,
  type Row,
  type Update,
} from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

export const PORTFOLIO_BROKERAGE_ONLY_TAG =
  "0020_v0126_portfolio_brokerage_only";

const ACCOUNTS = "performance_accounts";
const CONTRIBUTIONS = "contribution_accounts";
/** What names a tracked account, and has a parent category of its own. */
const LINKED = [CONTRIBUTIONS, "portfolio_accounts", "account_performance"];
const YEARS = "net_worth_annual";
const REFUSAL = "twoEmployerMatches";

/** The two parent categories, as this shipped. */
const RETIREMENT = "Retirement";
const PORTFOLIO = "Portfolio";
/** The account types that are always Retirement money, as this shipped. */
const RETIREMENT_ONLY = ["401k", "403b", "ira", "hsa"];
/** The tax types only those accounts hold: a brokerage's money is `afterTax`. */
const THEIR_TAX_TYPES = ["preTax", "taxFree", "hsa"];

const isRetirementOnly = (row: Row) =>
  RETIREMENT_ONLY.includes(String(row["account_type"]));

/** The active, matched contributions that share a match group, by the unique indexes' own keys: a
 *  job's, or without one a person's. */
function matchGroups(contributions: readonly Row[]) {
  const matched = contributions.filter(
    (c) =>
      !isEmpty(c["employer_match_type"]) &&
      c["employer_match_type"] !== "none" &&
      asBool(c["is_active"]) !== false &&
      !(isEmpty(c["job_id"]) && isEmpty(c["person_id"])),
  );
  return Map.groupBy(matched, (c) =>
    [
      isEmpty(c["job_id"]) ? "person" : "job",
      isEmpty(c["job_id"]) ? c["person_id"] : c["job_id"],
      c["account_type"],
    ].join(":"),
  );
}

/** A closed year's split with those accounts' money moved from Portfolio to Retirement; null when
 *  there is none to move. */
function movedSplit(stored: unknown): Row | null {
  const split = jsonObject(stored);
  const { retirement, portfolio } = split ?? {};
  if (!split || !isRow(retirement) || !isRow(portfolio)) return null;
  const moving = THEIR_TAX_TYPES.filter((type) => type in portfolio);
  if (moving.length === 0) return null;
  const amount = (side: Row, type: string) => Number(side[type] ?? 0);
  return {
    ...split,
    retirement: {
      ...retirement,
      ...Object.fromEntries(
        moving.map((type) => [
          type,
          roundToCents(amount(retirement, type) + amount(portfolio, type)),
        ]),
      ),
    },
    portfolio: Object.fromEntries(
      Object.entries(portfolio).filter(([type]) => !moving.includes(type)),
    ),
  };
}

// Gated on the value, which a converted row doesn't hold: a replay writes nothing.
export const PORTFOLIO_BROKERAGE_ONLY_CONVERTER = {
  tables: [ACCOUNTS, ...LINKED, YEARS],
  runs: "afterSql",
  refusals: {
    [REFUSAL]: {
      problem:
        "Contribution accounts of one type and one job, one marked Retirement and one Portfolio, both have an employer match, and a 401(k), 403(b), IRA or HSA is now always Retirement money, which can have one match",
      upgradeFix:
        "Start the previous Ledgr image (safe: nothing was committed), set the employer match to none on all but one of the listed accounts, then upgrade again.",
      restoreFix:
        "Restore it in the Ledgr version that made it, set the employer match to none on all but one of the listed accounts, take a new backup there and restore that one.",
    },
  },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const accounts = rowsOf(tables, ACCOUNTS);
    const retirementOnlyIds = new Set(
      accounts.filter(isRetirementOnly).map((a) => Number(a["id"])),
    );
    /** Marked Portfolio, and of one of the four types or linked to an account of one. */
    const isMarked = (row: Row) =>
      row["parent_category"] === PORTFOLIO &&
      (isRetirementOnly(row) ||
        (!isEmpty(row["performance_account_id"]) &&
          retirementOnlyIds.has(Number(row["performance_account_id"]))));

    const doubled = [...matchGroups(rowsOf(tables, CONTRIBUTIONS)).values()]
      .map((group) => ({
        moving: group.filter(isMarked),
        staying: group.filter((c) => c["parent_category"] === RETIREMENT),
      }))
      .filter(({ moving, staying }) => moving.length + staying.length > 1)
      .filter(({ moving }) => moving.length > 0);
    if (doubled.length > 0)
      throw new ConverterRefusal(REFUSAL, {
        [CONTRIBUTIONS]: doubled.flatMap(({ moving, staying }) =>
          [...moving, ...staying].map((c) => Number(c["id"])),
        ),
      });

    const marked = [ACCOUNTS, ...LINKED].map((table) => ({
      table,
      rows: rowsOf(tables, table).filter(isMarked),
    }));
    const years = rowsOf(tables, YEARS).flatMap((year) => {
      const split = movedSplit(year["portfolio_by_tax_location"]);
      return split ? [{ id: Number(year["id"]), split }] : [];
    });
    const updates: Update[] = [
      ...marked.flatMap(({ table, rows }) =>
        rows.map((row) => ({
          table,
          id: Number(row["id"]),
          set: { parent_category: RETIREMENT },
        })),
      ),
      ...years.map(({ id, split }) => ({
        table: YEARS,
        id,
        set: { portfolio_by_tax_location: split },
      })),
    ];
    return {
      updates,
      notes: [
        `rows moved to retirement money: ${marked.map(({ table, rows }) => `${rows.length} ${table}`).join(", ")}; ${years.length} closed years' split moved with them`,
      ],
    };
  },
} as const;
