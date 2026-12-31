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
  othersSoFar,
  personLimitCoverage,
  type RoomHousehold,
} from "@/lib/pure/contributions/limit-coverage";
import { roundToCents, sumBy } from "@/lib/utils/math";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import {
  groupViews,
  heldLimit,
  limitSums,
  othersOnLimit,
  withLimitRoom,
  type ContributionGroupEntry as GroupEntry,
} from "@/lib/pure/contributions/contribution-group";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import type { LimitResolver } from "./person-snapshot.types";
import { addMoney, NOTHING } from "./account-money-shares";

export function accountTypeSnapshots(
  rawContribs: ContributionAccountRow[],
  resolveContributionLimit: LimitResolver,
  categoryMap: Map<string, GroupEntry>,
  /** This year's salary of each job the person holds today, by its id. */
  salaryByJob: ReadonlyMap<number, number>,
  inPriorYearWindow: boolean,
  resolveContributionPriorYearLimit: LimitResolver,
  household: { rows: readonly ContributionAccountRow[] } & RoomHousehold,
) {
  const accountTypes: AccountTypeSnapshot[] = [];
  for (const [groupKey, data] of Array.from(categoryMap)) {
    const { categoryKey } = data;
    const limitCoverage = personLimitCoverage(categoryKey, household);
    const typeRows = rawContribs.filter((c) => c.accountType === categoryKey);
    const limit =
      heldLimit(typeRows) ??
      resolveContributionLimit(categoryKey, limitCoverage);
    const limited = categoriesWithIrsLimit().find((c) => c === categoryKey);
    const cfg = limited ? getAccountTypeConfig(limited) : null;
    const onLimit = limitSums(categoryMap, categoryKey);
    const matchCounts = cfg?.matchCountsTowardLimit ?? false;
    // Others' money is on an ended job's row too, when the person has no current one of the type.
    const owned = household.rows.filter(
      (c) => c.personId === household.personId && c.accountType === categoryKey,
    );
    const thisYear = othersOnLimit([...typeRows, ...owned]);
    const soFar = othersSoFar(categoryKey, household) ?? thisYear;
    // The percent to the limit is of the pay its money comes from. An ended job's line has none, and
    // nothing left to fix.
    const pay = data.endedJob
      ? 0
      : sumBy([...data.jobIds], (id) => salaryByJob.get(id)!);
    const views = withLimitRoom(
      groupViews(data, limit, pay, matchCounts),
      groupViews(onLimit, limit, pay, matchCounts, { thisYear, soFar }),
    );

    let priorYearSnapshot: AccountTypeSnapshot["priorYear"];
    if (inPriorYearWindow && cfg?.supportsPriorYearContrib && !data.endedJob) {
      const pyLimit = resolveContributionPriorYearLimit(
        categoryKey,
        limitCoverage,
      );
      // A shared family limit also holds the other spouse's prior-year money.
      const othersPrior = othersPriorYear(categoryKey, household);
      if (pyLimit > 0 && othersPrior !== null) {
        const amount = roundToCents(onLimit.priorYearAmount);
        priorYearSnapshot = {
          amount,
          limit: pyLimit,
          remaining: Math.max(0, pyLimit - amount - othersPrior),
          contribs: onLimit.priorYearContributions,
        };
      }
    }

    accountTypes.push(
      contributionCard(groupKey, data, data.endedJob ? [] : typeRows, {
        limit,
        limitCoverage,
        views,
        isMaxedOut:
          views.ytd.fundingPct >= 1 &&
          !onLimit.soFarKnown.includes("estimated"),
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
  const groups = Array.from(categoryMap.values());
  const retCats = groups.filter((d) => isRetirementMoney(d.parentCategory));
  const portCats = groups.filter((d) => isPortfolioParent(d.parentCategory));
  const soFar = (entries: GroupEntry[]) => {
    const money = entries.reduce((sum, d) => addMoney(sum, d.ytd), NOTHING);
    return {
      employee: roundToCents(money.contributions),
      match: roundToCents(money.employerMatch),
    };
  };
  const { employee: ytdActualRetirement, match: ytdActualRetirementMatch } =
    soFar(retCats);
  const { employee: ytdActualPortfolio, match: ytdActualPortfolioMatch } =
    soFar(portCats);
  const blendedRetWithoutMatch = roundToCents(
    retCats.reduce((s, d) => s + d.blendedEmployee, 0),
  );
  const blendedRetWithMatch = roundToCents(
    retCats.reduce((s, d) => s + d.blendedEmployee + d.blendedMatch, 0),
  );
  const blendedPortWithoutMatch = roundToCents(
    portCats.reduce((s, d) => s + d.blendedEmployee, 0),
  );
  const blendedPortWithMatch = roundToCents(
    portCats.reduce((s, d) => s + d.blendedEmployee + d.blendedMatch, 0),
  );

  return {
    retirementWithoutMatch,
    retirementWithMatch,
    portfolioWithoutMatch,
    portfolioWithMatch,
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
