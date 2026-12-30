import { calendarYear } from "@/lib/utils/date";
import { protectedProcedure } from "../../trpc";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { getAllPeople } from "@/server/data/people";
import { contributionRates } from "@/lib/pure/net-worth/contribution-rate";
import { loadAccountsSoFar } from "@/server/services/net-worth/accounts-so-far";
import { buildYearEndHistory } from "@/server/services/net-worth/year-end-history";
import { netWorthHistory } from "@/server/services/readings/net-worth";
import { zYearEndTargeting } from "@/lib/pure/net-worth/year-end-targeting.schema";

export const historyProcedures = {
  /**
   * Net worth at each year end for the charts, at market and at cost basis (the home at its
   * purchase price plus improvements).
   */
  listHistory: protectedProcedure
    .input(zYearEndTargeting)
    .query(({ ctx, input }) => netWorthHistory(ctx, input)),

  /** Extended history with per-category performance breakdowns and tax location data.
   *  Used by the spreadsheet view; heavier than listHistory (which feeds charts). */
  computeDetailedHistory: protectedProcedure
    .input(zYearEndTargeting)
    .query(async ({ ctx, input }) => {
      const [yearEndHistory, people] = await Promise.all([
        buildYearEndHistory(ctx.db, ctx.scope.asOf, {
          budgetProfileId: input?.budgetProfileId,
          budgetColumn: input?.budgetColumn,
        }),
        getAllPeople(ctx.db),
      ]);
      const soFar = await loadAccountsSoFar(ctx, yearEndHistory);

      const primaryPerson = getPrimaryPerson(people);
      const primaryBirthYear = primaryPerson
        ? calendarYear(primaryPerson.dateOfBirth)
        : null;

      // Pass through YearEndRow data, its metrics computed by buildYearEndHistory, with each year's
      // contribution rates: the year in progress reads this viewer's money in so far.
      const history = yearEndHistory.map((row) => ({
        year: row.year,
        netWorth: row.netWorth,
        netWorthCostBasis: row.netWorthCostBasis,
        netWorthMarket: row.netWorthMarket,
        houseValueCostBasis: row.houseValueCostBasis,
        portfolioTotal: row.portfolioTotal,
        portfolioByType: row.portfolioByType,
        cash: row.cash,
        cashEntered: row.cashEntered,
        houseValue: row.houseValue,
        mortgageBalance: row.mortgageBalance,
        otherAssets: row.otherAssets,
        otherLiabilities: row.otherLiabilities,
        grossIncome: row.grossIncome,
        combinedAgi: row.combinedAgi,
        isCurrent: row.isCurrent,
        perfLastUpdated: row.perfLastUpdated,
        perfContributions: row.perfContributions,
        perfGainLoss: row.perfGainLoss,
        performanceByCategory: row.performanceByCategory,
        performanceByParentCategory: row.performanceByParentCategory,
        portfolioByTaxLocation: row.portfolioByTaxLocation,
        ytdRatio: row.ytdRatio,
        contributionRates: contributionRates(row, soFar),
        // Pre-computed metrics (single computation path)
        wealthScoreMarket: row.wealthScoreMarket,
        wealthScoreCostBasis: row.wealthScoreCostBasis,
        aawScoreMarket: row.aawScoreMarket,
        aawScoreCostBasis: row.aawScoreCostBasis,
        fiProgress: row.fiProgress,
        fiTarget: row.fiTarget,
        fiTargetNotRecorded: row.fiTargetNotRecorded,
        averageAge: row.averageAge,
        effectiveIncome: row.effectiveIncome,
        lifetimeEarnings: row.lifetimeEarnings,
      }));

      return { years: history, primaryBirthYear };
    }),
};
