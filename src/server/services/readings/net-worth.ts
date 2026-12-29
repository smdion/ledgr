/**
 * The year-end history the Trends page's charts and Year-over-Year History read, and the
 * reading the chat reads: each year's net worth and its parts, with its change from the year
 * before and to the latest year.
 */
import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { withNetWorthChanges } from "@/lib/pure/net-worth/year-end-change";
import type { zYearEndTargeting } from "@/lib/pure/net-worth/year-end-targeting.schema";
import { calendarYear } from "@/lib/utils/date";
import { getAllPeople } from "@/server/data/people";
import type { RequestScope } from "@/server/data/request-scope";
import { buildYearEnd } from "@/server/services/net-worth/year-end-history";

type Ctx = { db: Db; scope: RequestScope };

/** Net worth at each year end, at market and at cost basis (the home at its purchase price
 *  plus improvements), each with its change. */
export async function netWorthHistory(
  ctx: Ctx,
  input: z.infer<typeof zYearEndTargeting>,
) {
  const [yearEnd, people] = await Promise.all([
    buildYearEnd(ctx.db, ctx.scope.asOf, input),
    getAllPeople(ctx.db),
  ]);

  const primaryPerson = getPrimaryPerson(people);
  const primaryBirthYear = primaryPerson
    ? calendarYear(primaryPerson.dateOfBirth)
    : null;

  // Totals from the shared year-end rows, which carry the cost-basis figures
  const history = yearEnd.rows.map((row) => {
    const totalLiabilities = row.mortgageBalance + row.otherLiabilities;
    const totalAssets =
      row.portfolioTotal + row.cash + row.houseValue + row.otherAssets;

    return {
      year: row.year,
      netWorth: row.netWorth,
      netWorthCostBasis: row.netWorthCostBasis,
      portfolioTotal: row.portfolioTotal,
      portfolioByType: row.portfolioByType,
      cash: row.cash,
      cashEntered: row.cashEntered,
      houseValue: row.houseValue,
      houseValueCostBasis: row.houseValueCostBasis,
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

  return {
    years: withNetWorthChanges(history),
    primaryBirthYear,
    /** Each loan the calculated mortgage balances leave out. */
    notes: yearEnd.notes,
    /** Each job whose pay this year's gross income leaves out. */
    payNotes: yearEnd.payNotes,
  };
}

/** The reading: the history, and the year whose every part the chat is sent (the one asked
 *  for, else the latest). `detailYear` is null when the year asked for has no row. */
export async function netWorthHistoryReading(
  ctx: Ctx,
  input: { year?: number } | undefined,
) {
  const { years, notes, payNotes } = await netWorthHistory(ctx, undefined);
  const latest = years.reduce<number | null>(
    (best, y) => (best === null || y.year > best ? y.year : best),
    null,
  );
  const asked = input?.year ?? latest;
  return {
    years,
    notes,
    payNotes,
    askedYear: asked,
    detailYear: years.some((y) => y.year === asked) ? asked : null,
  };
}
