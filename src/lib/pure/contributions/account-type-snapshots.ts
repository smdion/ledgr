import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
  getDefaultAccumulationOrder,
  isPortfolioParent,
  isRetirementMoney,
} from "@/lib/config/account-types";
import { contributionCard } from "@/lib/pure/contributions/contribution-card";
import {
  othersPriorYear,
  personLimitCoverage,
  type PriorYearHousehold,
} from "@/lib/pure/contributions/limit-coverage";
import { roundToCents } from "@/lib/utils/math";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import {
  groupViews,
  othersOnLimit,
  typeSums,
  withTypeRoom,
  type ContributionGroupEntry as GroupEntry,
} from "@/lib/pure/contributions/contribution-group";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { addMoney, type AccountMoney } from "./account-money-shares";

export function accountTypeSnapshots(
  rawContribs: ContributionAccountRow[],
  resolveContributionLimit: (
    accountType: string,
    hsaCoverageType: string | null,
  ) => number,
  categoryMap: Map<string, GroupEntry>,
  salary: number,
  inPriorYearWindow: boolean,
  resolveContributionPriorYearLimit: (
    accountType: string,
    hsaCoverageType: string | null,
  ) => number | null,
  household: { rows: readonly ContributionAccountRow[] } & PriorYearHousehold,
) {
  const accountTypes: AccountTypeSnapshot[] = [];
  for (const [groupKey, data] of Array.from(categoryMap)) {
    const { categoryKey } = data;
    const limitCoverage = personLimitCoverage(categoryKey, household);
    const limit = resolveContributionLimit(categoryKey, limitCoverage);
    const limited = categoriesWithIrsLimit().find((c) => c === categoryKey);
    const cfg = limited ? getAccountTypeConfig(limited) : null;
    const ofType = typeSums(categoryMap, categoryKey);
    const matchCounts = cfg?.matchCountsTowardLimit ?? false;
    const typeRows = rawContribs.filter((c) => c.accountType === categoryKey);
    // Others' money is on an ended job's row too, when the person has no current one of the type.
    const owned = household.rows.filter(
      (c) => c.personId === household.personId && c.accountType === categoryKey,
    );
    const others = othersOnLimit([...typeRows, ...owned]);
    // An ended job's line has no percent of pay to the limit, and nothing left to fix.
    const pay = data.endedJob ? 0 : salary;
    const views = withTypeRoom(
      groupViews(data, limit, pay, matchCounts),
      groupViews(ofType, limit, pay, matchCounts, others),
    );

    let priorYearSnapshot: AccountTypeSnapshot["priorYear"];
    if (inPriorYearWindow && cfg?.supportsPriorYearContrib && !data.endedJob) {
      const pyLimit = resolveContributionPriorYearLimit(
        categoryKey,
        limitCoverage,
      );
      // A shared family limit also holds the other spouse's prior-year money.
      const othersPrior = othersPriorYear(categoryKey, household);
      if (pyLimit !== null && pyLimit > 0 && othersPrior !== null) {
        const amount = roundToCents(ofType.priorYearAmount);
        priorYearSnapshot = {
          amount,
          limit: pyLimit,
          remaining: Math.max(0, pyLimit - amount - othersPrior),
          contribs: ofType.priorYearContributions,
        };
      }
    }

    accountTypes.push(
      contributionCard(groupKey, data, data.endedJob ? [] : typeRows, {
        limit,
        limitCoverage,
        views,
        priorYear: priorYearSnapshot,
      }),
    );
  }

  const order = getDefaultAccumulationOrder() as string[];
  const rank = ({ categoryKey }: AccountTypeSnapshot) => {
    const at = order.indexOf(categoryKey);
    return at === -1 ? 99 : at;
  };
  accountTypes.sort((a, b) => rank(a) - rank(b));

  return { accountTypes };
}

export function contributionTotals(
  accountTypes: AccountTypeSnapshot[],
  categoryMap: Map<string, GroupEntry>,
) {
  const retirement = accountTypes.filter((a) =>
    isRetirementMoney(a.parentCategory),
  );
  const portfolio = accountTypes.filter((a) =>
    isPortfolioParent(a.parentCategory),
  );
  const retirementWithoutMatch = roundToCents(
    retirement.reduce((s, a) => s + a.employeeContrib, 0),
  );
  const retirementWithMatch = roundToCents(
    retirement.reduce((s, a) => s + a.totalContrib, 0),
  );
  const portfolioWithoutMatch = roundToCents(
    portfolio.reduce((s, a) => s + a.employeeContrib, 0),
  );
  const portfolioWithMatch = roundToCents(
    portfolio.reduce((s, a) => s + a.totalContrib, 0),
  );

  // Year to date and blended totals: the groups' own, by parent category.
  const catEntries = Array.from(categoryMap.entries());
  const retCats = catEntries.filter(([, d]) =>
    isRetirementMoney(d.parentCategory),
  );
  const portCats = catEntries.filter(([, d]) =>
    isPortfolioParent(d.parentCategory),
  );
  const soFar = (groups: typeof catEntries) => {
    const money = groups.reduce<AccountMoney | null>(
      (sum, [, d]) => addMoney(sum, d.ytd),
      null,
    );
    return {
      employee: roundToCents(money?.contributions ?? 0),
      match: roundToCents(money?.employerMatch ?? 0),
    };
  };
  const { employee: ytdActualRetirement, match: ytdActualRetirementMatch } =
    soFar(retCats);
  const { employee: ytdActualPortfolio, match: ytdActualPortfolioMatch } =
    soFar(portCats);
  const blendedRetWithoutMatch = roundToCents(
    retCats.reduce((s, [, d]) => s + d.blendedEmployee, 0),
  );
  const blendedRetWithMatch = roundToCents(
    retCats.reduce((s, [, d]) => s + d.blendedEmployee + d.blendedMatch, 0),
  );
  const blendedPortWithoutMatch = roundToCents(
    portCats.reduce((s, [, d]) => s + d.blendedEmployee, 0),
  );
  const blendedPortWithMatch = roundToCents(
    portCats.reduce((s, [, d]) => s + d.blendedEmployee + d.blendedMatch, 0),
  );

  return {
    retirementWithoutMatch,
    retirementWithMatch,
    portfolioWithoutMatch,
    portfolioWithMatch,
    /** Whether any row has actuals: with none, the year to date reads the planned year. */
    hasActuals: catEntries.some(([, d]) => d.ytd !== null),
    ytdActualRetirement,
    ytdActualPortfolio,
    ytdActualRetirementMatch,
    ytdActualPortfolioMatch,
    blendedRetWithoutMatch,
    blendedRetWithMatch,
    blendedPortWithoutMatch,
    blendedPortWithMatch,
  };
}
