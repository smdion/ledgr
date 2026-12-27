import { eq, inArray, lt } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { moneySum } from "@/lib/db/compat";
import { isDiscountBasisEmployerContribution } from "@/lib/config/account-types";
import type { PlanPurchases } from "@/lib/pure/accounts/tax-buckets/row-basis";

// A year's rows in one order on either database: SQLite answered ORDER BY
// year from the unique index, PostgreSQL in its scan order. Text compares
// by code unit (SQLite's BINARY); PostgreSQL's follows its locale.
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** No owner (a joint account's row) first, as SQLite sorts NULL. */
const byOwner = (a: number | null, b: number | null) =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : a - b;

/** Every annual_performance row, by year, then category. */
export async function getAnnualPerformance(db: DbOrTx) {
  const rows = await db.select().from(schema.annualPerformance);
  return rows.sort((a, b) => a.year - b.year || byText(a.category, b.category));
}

/** One year's annual_performance rows, in no set order. */
export function getAnnualRowsOfYear(db: DbOrTx, year: number) {
  const a = schema.annualPerformance;
  return db.select().from(a).where(eq(a.year, year));
}

/** Every earlier year's annual_performance rows, in no set order. */
export function getAnnualRowsBefore(db: DbOrTx, year: number) {
  const a = schema.annualPerformance;
  return db.select().from(a).where(lt(a.year, year));
}

/** Every stored Roth basis row (account_basis), in no set order. */
export function listAccountBasis(db: DbOrTx) {
  return db.select().from(schema.accountBasis);
}

/** One year's account_performance rows, in no set order. */
export function getAccountRowsOfYear(db: DbOrTx, year: number) {
  const a = schema.accountPerformance;
  return db.select().from(a).where(eq(a.year, year));
}

/** The accounts, each stock plan with its recorded purchases, every year's (DESIGN § ESPP
 *  Accounting). Reads nothing when there is no such plan. */
export async function withPlanPurchases<
  A extends Pick<
    typeof schema.performanceAccounts.$inferSelect,
    "id" | "accountType" | "subType"
  >,
>(
  db: DbOrTx,
  accounts: readonly A[],
): Promise<(A & { purchases?: PlanPurchases })[]> {
  const plans = accounts.filter((a) =>
    isDiscountBasisEmployerContribution(a.accountType, a.subType),
  );
  if (plans.length === 0) return [...accounts];
  const r = schema.accountPerformance;
  const totals = await db
    .select({
      id: r.performanceAccountId,
      marketValue: moneySum(r.totalContributions),
      discount: moneySum(r.employerContributions),
    })
    .from(r)
    .where(
      inArray(
        r.performanceAccountId,
        plans.map((a) => a.id),
      ),
    )
    .groupBy(r.performanceAccountId);
  const byId = new Map(
    totals.map((t) => [
      t.id,
      { marketValue: Number(t.marketValue), discount: Number(t.discount) },
    ]),
  );
  return accounts.map((a) => ({ ...a, purchases: byId.get(a.id) }));
}

/** Every account_performance row, by year, institution, label, owner, then
 *  id. */
export async function getAccountPerformance(db: DbOrTx) {
  const rows = await db.select().from(schema.accountPerformance);
  return rows.sort(
    (a, b) =>
      a.year - b.year ||
      byText(a.institution, b.institution) ||
      byText(a.accountLabel, b.accountLabel) ||
      byOwner(a.ownerPersonId, b.ownerPersonId) ||
      a.id - b.id,
  );
}
