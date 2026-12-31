/**
 * The tables a query reads that aren't one stored table: the budget app's transactions as the
 * Expenses page counts them, the budget a line and column at a time, the plan a year at a time and
 * Performance's yearly totals, each from the calculation its page uses.
 */
import { eq } from "drizzle-orm";
import { getActiveBudgetApi } from "@/lib/budget-api";
import { RETIREMENT_PAGE_PARENT } from "@/lib/config/retirement-page-view";
import * as schema from "@/lib/db/schema";
import {
  clampBudgetColumn,
  readableBudgetItemAmount,
} from "@/lib/pure/budget/item-amount";
import { spendingPlace } from "@/lib/pure/budget/category-spend";
import { transactionsRead } from "@/lib/pure/budget/merchant-spend";
import { transactionLines } from "@/lib/pure/budget/transaction-lines";
import { filterYearByParentCategory } from "@/lib/pure/retirement/parent-category-filter";
import { planYearRow } from "@/lib/pure/retirement/plan-year-row";
import { runDeflator } from "@/lib/pure/simulation/dollars";
import { roundToCents } from "@/lib/utils/math";
import { activeProfileNames } from "@/server/data/active-profile-names";
import { getActiveBudgetProfile } from "@/server/data/budget-profiles";
import { getActiveBudgetColumn } from "@/server/data/column-settings";
import { listClosedYears } from "@/server/data/performance-rows";
import { loadPerformanceTotals } from "@/server/services/performance/totals";
import { syncedHistory } from "@/server/services/budget/synced-history";
import { planRuns } from "@/server/services/readings/plan-run";
import type { OlderYears } from "./older-years";
import type { Cell } from "./sandbox";
import { cellOf, type HouseholdTable, type QueryCtx } from "./stored-tables";

/** A table built from objects: its columns are the keys given, in order. */
function shaped<K extends string>(spec: {
  name: string;
  columns: readonly K[];
  /** The columns that can be missing (NULL). */
  missing?: readonly K[];
  note: string;
  rows: (ctx: QueryCtx, older: OlderYears) => Promise<Record<K, unknown>[]>;
}): HouseholdTable {
  return {
    name: spec.name,
    columns: spec.columns.map((c) => (spec.missing?.includes(c) ? `${c}?` : c)),
    note: spec.note,
    load: async (ctx, older) =>
      (await spec.rows(ctx, older)).map((row): Cell[] =>
        spec.columns.map((c) => cellOf(row[c])),
      ),
  };
}

const people = shaped({
  name: "people",
  columns: ["id", "name", "birth_year", "is_primary"],
  note: "The household. A month Medicare started, typed on Settings, isn't here.",
  rows: async ({ db }) =>
    (await db.select().from(schema.people)).map((p) => ({
      id: p.id,
      name: p.name,
      birth_year: Number(p.dateOfBirth.slice(0, 4)),
      is_primary: p.isPrimaryUser,
    })),
});

const activeProfiles = shaped({
  name: "active_profiles",
  columns: ["kind", "name"],
  missing: ["name"],
  note: "The profile in use for retirement, salary, contribution and budget.",
  rows: async ({ db }) =>
    Object.entries(await activeProfileNames(db)).map(([kind, name]) => ({
      kind,
      name,
    })),
});

/** What the budget app holds: the synced years, and `older` ones fetched for this question. */
export async function appTransactions(ctx: QueryCtx, older: OlderYears) {
  const history = await syncedHistory(ctx);
  if (history.service === null) return { state: "notConnected" as const };
  if (history.cached === null) return { state: "notSynced" as const };
  const { cached, groups, excludedNames } = history;
  const fetched = older && "from" in older ? older : null;
  return {
    state: "read" as const,
    entries: transactionsRead(cached, fetched),
    placeOf: spendingPlace(groups, excludedNames),
    from: fetched?.from ?? cached.from,
    through: cached.through,
    olderFailed: older && "failed" in older ? older.failed : null,
  };
}

const transactions = shaped({
  name: "transactions",
  columns: [
    "transaction_no",
    "date",
    "month",
    "year",
    "payee",
    "category",
    "category_group",
    "account",
    "amount",
    "is_spending",
    "spent",
  ],
  missing: ["payee", "category", "category_group", "spent"],
  note: "The budget app's transactions, one row per line of a split. amount is signed (money out is negative). spent is money out as a plus, refunds as a minus, and NULL for transfers and income: sum(spent) is spending. Count purchases with count(distinct transaction_no). month is 'YYYY-MM'. A month in progress is partial.",
  rows: async (ctx, older) => {
    const read = await appTransactions(ctx, older);
    if (read.state !== "read") return [];
    return read.entries.flatMap((t, i) =>
      transactionLines([t]).map((line) => {
        const place = read.placeOf(line);
        return {
          transaction_no: i + 1,
          date: t.date,
          month: t.date.slice(0, 7),
          year: Number(t.date.slice(0, 4)),
          payee: t.payeeName,
          category: place?.entry?.name ?? line.categoryName,
          category_group: place?.entry?.g.name ?? null,
          account: t.accountName,
          amount: roundToCents(line.amount),
          is_spending: place !== null,
          spent: place ? roundToCents(-line.amount) : null,
        };
      }),
    );
  },
});

const budgetLines = shaped({
  name: "budget_lines",
  columns: [
    "profile",
    "is_active_profile",
    "budget_column",
    "is_active_column",
    "column_months",
    "category",
    "line",
    "monthly_amount",
    "is_essential",
    "counts_as",
    "app_category",
  ],
  missing: ["column_months", "monthly_amount", "counts_as", "app_category"],
  note: "The budget: one row per line and budget column. Today's budget is is_active_profile = 1 and is_active_column = 1; other columns are alternatives, never summed. column_months is how many months a year a column runs, where set. counts_as is which of Dave Ramsey's spending categories the line counts as (not_compared: left out of that comparison); NULL: nobody has said yet. app_category is the transactions category it's linked to; with none, match names yourself and say so.",
  rows: async ({ db }) => {
    const [profiles, items, active, column, service] = [
      await db.select().from(schema.budgetProfiles),
      await db.select().from(schema.budgetItems),
      await getActiveBudgetProfile(db),
      await getActiveBudgetColumn(db),
      await getActiveBudgetApi(db),
    ];
    const links =
      service === "none"
        ? []
        : await db
            .select()
            .from(schema.budgetItemCategoryLinks)
            .where(eq(schema.budgetItemCategoryLinks.service, service));
    const linked = new Map(links.map((l) => [l.budgetItemId, l.categoryName]));
    return profiles.flatMap((profile) =>
      items
        .filter((item) => item.profileId === profile.id)
        .flatMap((item) =>
          profile.columnLabels.map((label, col) => ({
            profile: profile.name,
            is_active_profile: profile.id === active?.id,
            budget_column: label,
            is_active_column: col === clampBudgetColumn(profile, column),
            column_months: profile.columnMonths?.[col] ?? null,
            category: item.category,
            line: item.subcategory,
            monthly_amount: readableBudgetItemAmount(
              item.amounts,
              col,
              profile.columnLabels.length,
            ),
            is_essential: item.isEssential,
            counts_as: item.countsAs,
            app_category: linked.get(item.id) ?? null,
          })),
        ),
    );
  },
});

type PlanColumn = keyof ReturnType<typeof planYearRow>;
const PLAN_COLUMNS = [
  "year",
  "phase",
  "pay",
  "spending",
  "own_contributions",
  "employer_contributions",
  "withdrawals",
  "traditional_withdrawals",
  "roth_withdrawals",
  "social_security",
  "required_withdrawal",
  "income_tax",
  "roth_conversion",
  "roth_conversion_tax",
  "medicare_surcharge",
  "early_withdrawal_penalty",
  "shortfall",
  "balance_end",
  "traditional_balance",
  "roth_balance",
  "hsa_balance",
  "brokerage_balance",
  "growth_rate",
] as const satisfies readonly PlanColumn[];

const planYears = shaped({
  name: "plan_years",
  columns: PLAN_COLUMNS,
  missing: [
    "pay",
    ...PLAN_COLUMNS.slice(
      PLAN_COLUMNS.indexOf("own_contributions"),
      PLAN_COLUMNS.indexOf("balance_end"),
    ),
  ],
  note: "The saved retirement plan at fixed returns, one row a year, all in today's dollars, Retirement money only (as the Retirement page counts). It's a forecast. In the first year, contributions are what is left to save this year; pay and spending are a whole year's. pay is NULL in a retired year with no work. Retired-only columns are NULL in working years: a working year's tax isn't in the plan, so use the paycheck page. shortfall is spending the money couldn't cover, already left out of spending. No rows: the plan isn't set up, or its growth choice isn't picked yet. The Simulation's odds are in the retirement_verdict page.",
  rows: async (ctx) => {
    const { baseline } = await planRuns(ctx);
    if (!baseline.result) return [];
    const deflate = runDeflator(baseline.settings);
    return baseline.result.projectionByYear.map((year) => {
      const row = filterYearByParentCategory(year, RETIREMENT_PAGE_PARENT);
      return planYearRow(
        row,
        (value) => roundToCents(deflate(value, row.year)),
        (value) => roundToCents(deflate(value, row.year, "end")),
      );
    });
  },
});

const annualPerformance = shaped({
  name: "annual_performance",
  columns: [
    "year",
    "category",
    "beginning_balance",
    "total_contributions",
    "yearly_gain_loss",
    "ending_balance",
    "annual_return_pct",
    "employer_contributions",
    "distributions",
    "fees",
    "rollovers",
    "lifetime_gains",
    "lifetime_contributions",
    "lifetime_match",
    "is_finalized",
  ],
  missing: [
    "annual_return_pct",
    "lifetime_gains",
    "lifetime_contributions",
    "lifetime_match",
  ],
  note: "One row per year and category, some overlapping (one category can be the whole): never sum categories. total_contributions includes employer_contributions.",
  rows: async ({ db }) => {
    const { rows } = await loadPerformanceTotals(db);
    const closedYears = await listClosedYears(db);
    return rows.map((row) => ({
      year: row.year,
      category: row.category,
      beginning_balance: row.beginningBalance,
      total_contributions: row.totalContributions,
      yearly_gain_loss: row.yearlyGainLoss,
      ending_balance: row.endingBalance,
      annual_return_pct: row.annualReturnPct,
      employer_contributions: row.employerContributions,
      distributions: row.distributions,
      fees: row.fees,
      rollovers: row.rollovers,
      lifetime_gains: row.lifetime?.lifetimeGains,
      lifetime_contributions: row.lifetime?.lifetimeContributions,
      lifetime_match: row.lifetime?.lifetimeMatch,
      is_finalized: closedYears.has(row.year),
    }));
  },
});

export const SHAPED_TABLES: readonly HouseholdTable[] = [
  transactions,
  budgetLines,
  planYears,
  annualPerformance,
  people,
  activeProfiles,
];
