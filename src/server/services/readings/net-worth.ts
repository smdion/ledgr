/**
 * The year-end history the Trends page's charts and Year-over-Year History read, and the
 * reading the chat reads: each year's net worth and its parts, with its change from the year
 * before and to the latest year.
 */
import type { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { getActiveMortgageLoan } from "@/lib/pure/debts/mortgage-balance";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { withNetWorthChanges } from "@/lib/pure/net-worth/year-end-change";
import type { zYearEndTargeting } from "@/lib/pure/net-worth/year-end-targeting.schema";
import { calendarYear } from "@/lib/utils/date";
import { toNumber } from "@/lib/utils/numbers";
import { getAllPeople } from "@/server/data/people";
import type { RequestScope } from "@/server/data/request-scope";
import { buildYearEndHistory } from "@/server/services/net-worth/year-end-history";

type Ctx = { db: Db; scope: RequestScope };

/** Net worth at each year end, at market and at cost basis (the home at its purchase price
 *  plus improvements), each with its change. */
export async function netWorthHistory(
  ctx: Ctx,
  input: z.infer<typeof zYearEndTargeting>,
) {
  const [yearEndHistory, people, mortgageLoansAll] = await Promise.all([
    buildYearEndHistory(ctx.db, ctx.scope.asOf, {
      budgetProfileId: input?.budgetProfileId,
      budgetColumn: input?.budgetColumn,
    }),
    getAllPeople(ctx.db),
    ctx.db.select().from(schema.mortgageLoans),
  ]);

  const primaryPerson = getPrimaryPerson(people);
  const primaryBirthYear = primaryPerson
    ? calendarYear(primaryPerson.dateOfBirth)
    : null;

  // Purchase price for cost basis: use earliest mortgage (or active) as the property
  const activeMortgageForHistory = getActiveMortgageLoan(mortgageLoansAll);
  const purchasePrice = activeMortgageForHistory
    ? toNumber(activeMortgageForHistory.propertyValuePurchase)
    : 0;

  // Derive cost-basis and totals from shared year-end rows
  const history = yearEndHistory.map((row) => {
    const totalLiabilities = row.mortgageBalance + row.otherLiabilities;
    const totalAssets =
      row.portfolioTotal + row.cash + row.houseValue + row.otherAssets;
    const houseValueCostBasis =
      row.houseValue > 0 ? purchasePrice + row.homeImprovements : 0;
    const totalAssetsCB =
      row.portfolioTotal + row.cash + houseValueCostBasis + row.otherAssets;

    return {
      year: row.year,
      netWorth: row.netWorth,
      netWorthCostBasis: totalAssetsCB - totalLiabilities,
      portfolioTotal: row.portfolioTotal,
      portfolioByType: row.portfolioByType,
      cash: row.cash,
      houseValue: row.houseValue,
      houseValueCostBasis,
      mortgageBalance: row.mortgageBalance,
      otherAssets: row.otherAssets,
      otherLiabilities: row.otherLiabilities,
      totalAssets,
      totalLiabilities,
      grossIncome: row.grossIncome,
      effectiveIncome: row.effectiveIncome,
      averageAge: row.averageAge,
      combinedAgi: row.combinedAgi,
      // Null: not recorded (the current year never is until finalized).
      effectiveTaxRate: row.effectiveTaxRate,
      taxesPaid: row.taxesPaid,
      isCurrent: row.isCurrent,
      snapshotDate: row.snapshotDate,
    };
  });

  return { years: withNetWorthChanges(history), primaryBirthYear };
}

/** The reading: the history, and the year whose every part the chat is sent (the one asked
 *  for, else the latest). `detailYear` is null when the year asked for has no row. */
export async function netWorthHistoryReading(
  ctx: Ctx,
  input: { year?: number } | undefined,
) {
  const { years } = await netWorthHistory(ctx, undefined);
  const latest = years.reduce<number | null>(
    (best, y) => (best === null || y.year > best ? y.year : best),
    null,
  );
  const asked = input?.year ?? latest;
  return {
    years,
    askedYear: asked,
    detailYear: years.some((y) => y.year === asked) ? asked : null,
  };
}
