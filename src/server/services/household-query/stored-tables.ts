/**
 * The stored tables a query may read: an allow-list, so a new table, a key, a sign-in or an audit
 * log is unseen until someone adds it here. Column names come from the schema; the notes say only
 * what a name can't.
 */
import {
  getTableColumns,
  getTableName,
  is,
  isNull,
  type SQL,
} from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/lib/db/schema";
import * as pgSchema from "@/lib/db/schema-pg";
import type { Permission } from "@/lib/config/permissions";
import type { Db } from "@/lib/db";
import type { ReadMemo, RequestScope } from "@/server/data/request-scope";
import { maskNumbers } from "@/lib/utils/mask-numbers";
import type { OlderYears } from "./older-years";
import type { Cell } from "./sandbox";

export type QueryCtx = { db: Db; scope: RequestScope; reads?: ReadMemo };

export type HouseholdTable = {
  name: string;
  /** Column names, "?" after one that can be missing (NULL). */
  columns: string[];
  note: string;
  /** The permission the page showing these rows asks for; absent: any signed-in person. */
  needs?: Permission;
  /** `older` is the older transactions fetched for this query. */
  load: (ctx: QueryCtx, older: OlderYears) => Promise<Cell[][]>;
};

/** Columns no question needs: free text notes, housekeeping stamps, other apps' ids, and the two
 *  growth settings that `growth_choice` replaced. JSON columns are left out by type. */
const LEFT_OUT =
  /^(notes?|description|sort_order|display_order|source|created_.*|updated_.*|external_.*|api_.*|is_seeded|.*_seen_at|transfer_pair_id|last_synced_at|voided_at|glide_path|growth)$/;

/** A stored value as SQLite holds it: money as a number, yes/no as 1/0, a typed text with any
 *  account number hidden; a missing one stays missing. */
export function cellOf(value: unknown, isNumeric = false): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  return isNumeric ? Number(text) : maskNumbers(text).slice(0, MAX_TEXT);
}

/** The most of one typed text a query sees: a payee or a label, not an essay. */
const MAX_TEXT = 200;

/** Each PostgreSQL table by name. Only it says which columns are money: SQLite keeps those as
 *  text. */
const PG_TABLES = new Map<string, PgTable>(
  Object.values(pgSchema).flatMap((table) =>
    is(table, PgTable) ? [[getTableName(table), table] as const] : [],
  ),
);

/** The table's number columns and JSON columns, by key. */
function kindsOf(name: string) {
  const table = PG_TABLES.get(name);
  if (!table) throw new Error(`no table "${name}" in the schema`);
  const ofKind = (type: RegExp) =>
    new Set(
      Object.entries(getTableColumns(table))
        .filter(([, column]) => type.test(column.getSQLType()))
        .map(([key]) => key),
    );
  return { numeric: ofKind(/^(numeric|real|double)/), json: ofKind(/^json/) };
}

function stored(
  table: PgTable,
  name: string,
  note: string,
  options: {
    keep?: readonly string[];
    needs?: Permission;
    /** The rows that count, where some don't. */
    where?: SQL;
  } = {},
): HouseholdTable {
  const { numeric, json } = kindsOf(name);
  const kept = Object.entries(getTableColumns(table)).filter(
    ([key, column]) =>
      !json.has(key) &&
      (options.keep?.includes(column.name) || !LEFT_OUT.test(column.name)),
  );
  return {
    name,
    columns: kept.map(([, c]) => (c.notNull ? c.name : `${c.name}?`)),
    note,
    ...(options.needs && { needs: options.needs }),
    load: async (ctx) => {
      const rows = await ctx.db
        .select(Object.fromEntries(kept))
        .from(table)
        .where(options.where);
      return rows.map((row) =>
        kept.map(([key]) => cellOf(row[key], numeric.has(key))),
      );
    },
  };
}

export const STORED_TABLES: readonly HouseholdTable[] = [
  stored(
    schema.jobs,
    "jobs",
    "Pay isn't here: it's in the paycheck page. is_speculative = 1 is a what-if job, not a real one. first_check_early_year is a year the person picked because its January 1 paycheck was paid the December before: that year counts one check fewer (26, not 27) and the year before one more. Empty means none was picked.",
  ),
  stored(
    schema.historicalSalaries,
    "historical_salaries",
    "Past pay by person and year.",
  ),
  stored(
    schema.savingsGoals,
    "savings_goals",
    "The savings funds. target_months counts months of expenses.",
  ),
  stored(
    schema.savingsMonthly,
    "savings_monthly",
    "Each fund's balance as recorded for a month; the latest month_date is its newest balance, so never sum months.",
  ),
  stored(
    schema.savingsGoalProfileAllocations,
    "savings_goal_profile_allocations",
    "What each fund is given a month, under each budget profile: count only the active one's (budget_lines.is_active_profile).",
  ),
  stored(
    schema.savingsAllocationOverrides,
    "savings_allocation_overrides",
    "A month's own contribution to a fund, in place of the usual one.",
  ),
  stored(
    schema.savingsPlannedTransactions,
    "savings_planned_transactions",
    "Planned money in (+) and out (-) of a fund.",
    { keep: ["description"] },
  ),
  stored(
    schema.contributionAccounts,
    "contribution_accounts",
    "The accounts money goes into, and their match rules (percents of pay are 0.04 = 4%). The amounts are in the paycheck and savings_rate pages, and so are the money in so far this year and the room left under a limit (paycheck).",
  ),
  stored(
    schema.contributionLimits,
    "contribution_limits",
    "The law's limits by tax year. A person's own limit and the room left under it are in the paycheck page: never subtract contributions from these.",
  ),
  stored(
    schema.debts,
    "debts",
    "Every debt but mortgages. Today's balance is coalesce(api_balance, balance). A row with paid_off_date is paid.",
    { keep: ["api_balance"] },
  ),
  stored(
    schema.mortgageLoans,
    "mortgage_loans",
    "Loan terms and monthly parts. The balance owed today is in the net_worth_history page unless api_balance has it.",
    { keep: ["api_balance"] },
  ),
  stored(
    schema.mortgageExtraPayments,
    "mortgage_extra_payments",
    "is_actual = 1 was paid; 0 is planned.",
  ),
  stored(schema.propertyTaxes, "property_taxes", "One row a year."),
  stored(schema.utilityService, "utility_service", "Each metered utility."),
  stored(
    schema.utilityReading,
    "utility_reading",
    "Each utility's cost and usage by month (service_id).",
  ),
  stored(
    schema.homeImprovementItems,
    "home_improvement_items",
    "Work done on the home, by year.",
    { keep: ["description"] },
  ),
  stored(
    schema.otherAssetItems,
    "other_asset_items",
    "Cars and other things owned: a value holds from its year until a later row for the same name.",
  ),
  stored(
    schema.netWorthAnnual,
    "net_worth_annual",
    "One row per year-end, the present year not included. NULL is not known. Net worth itself comes from the net_worth_history page.",
  ),
  stored(
    schema.performanceAccounts,
    "performance_accounts",
    "The investment accounts. parent_category says whether an account is Retirement money or other Portfolio money. contribution_scaling is how a yearly dollar amount paid in grows in the plan: scales_with_salary with pay (never a 401(k), 403(b), IRA or HSA), fixed_amount with the IRS limits, fixed_dollars not at all.",
  ),
  stored(
    schema.accountPerformance,
    "account_performance",
    "One row per account and year. total_contributions is all the money paid in, employer_contributions the employer's part of it: the household's own is the first less the second. figures_through matters in the present year's row only: the day it is recorded through. Later money isn't in the row, and NULL there means nothing is recorded yet, not $0. So never answer how much has gone in this year from these rows: the paycheck page has it.",
  ),
  stored(
    schema.annualPerformance,
    "annual_performance",
    "One row per year and category, some overlapping (one category can be the whole): never sum categories. total_contributions includes employer_contributions. Rows with is_finalized = 0 can be out of date: use the investment_performance page.",
  ),
  stored(
    schema.accountBasis,
    "account_basis",
    "Roth money put in or converted, by account and year.",
  ),
  stored(
    schema.portfolioSnapshots,
    "portfolio_snapshots",
    "The days balances were recorded; the latest is today's portfolio.",
  ),
  stored(
    schema.portfolioAccounts,
    "portfolio_accounts",
    "Each account's balance in one snapshot (snapshot_id): never sum across snapshots. tax_type: preTax is Traditional, taxFree is Roth, afterTax is brokerage.",
  ),
  stored(
    schema.brokerageGoals,
    "brokerage_goals",
    "Goals paid from the brokerage account.",
  ),
  stored(
    schema.selfLoans,
    "self_loans",
    "Money one savings fund lent another.",
  ),
  stored(
    schema.retirementProfiles,
    "retirement_profiles",
    "The plan's settings, one row per profile: see active_profiles for the one in use. growth_choice is what the plan and the Simulation grow at: default is Balanced, moneyGuy is Money Guy's rate, typedRates is the rates in return_rate_table. NULL: nobody has picked one yet, so there is no plan.",
  ),
  stored(
    schema.retirementProfilePeople,
    "retirement_profile_people",
    "Each person's part of a plan. social_security_pia is a month's benefit at full retirement age.",
  ),
  stored(
    schema.retirementBudgetChanges,
    "retirement_budget_changes",
    "A plan's spending changes by year.",
  ),
  stored(
    schema.returnRateTable,
    "return_rate_table",
    "The household's own growth rates by the primary person's age. A plan uses them only where its growth_choice is typedRates.",
  ),
  stored(schema.scenarios, "scenarios", "Saved sets of profiles."),
  stored(schema.securities, "securities", "The funds and stocks held.", {
    needs: "portfolio",
  }),
  stored(
    schema.simplefinAccounts,
    "simplefin_accounts",
    "Bank-linked accounts and their last balance.",
    { needs: "portfolio" },
  ),
  stored(
    schema.holdingObservations,
    "holding_observations",
    "Shares and value of each holding on each day seen: use one balance_date per account, never a sum over days.",
    { needs: "portfolio" },
  ),
  stored(
    schema.investmentTransactions,
    "investment_transactions",
    "Buys, sells, dividends and transfers in the linked investment accounts.",
    {
      needs: "portfolio",
      keep: ["description"],
      // One the bank took back counts nowhere in Ledgr.
      where: isNull(schema.investmentTransactions.voidedAt),
    },
  ),
];
