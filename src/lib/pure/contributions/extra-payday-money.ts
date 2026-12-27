/** The money a year's extra payday (a 27th or 53rd) adds to pay with no IRS limit. A per-paycheck
 *  figure leaves it out: the rest of the year ÷ the job's regular checks is one check's money. */
import { isRetirementMoney } from "@/lib/config/account-types";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import { addMoney, type AccountMoney } from "./account-money-shares";
import type {
  HouseholdSavings,
  SavingsAccount,
  SavingsGroup,
} from "./savings-rate";
import type { ViewAwareTotals } from "./view-metrics";
import type { ExtraPayday, ViewMode } from "./view-mode";
import type { RowYearMoney } from "./year-money";

type Card = Pick<SavingsAccount, "parentCategory" | "extraPayday">;

/** Adds a row's extra payday money to its group: its planned year's, and the same part of its
 *  year-end. */
export function addExtraPayday(
  entry: { extraPayday?: ExtraPayday },
  { employee, match, extraPayday }: RowYearMoney,
  yearEnd: AccountMoney,
) {
  if (!extraPayday) return;
  const { contributions, employerMatch } = extraPayday;
  const atYearEnd = {
    contributions:
      yearEnd.contributions * safeDivide(contributions, employee, 0),
    employerMatch: yearEnd.employerMatch * safeDivide(employerMatch, match, 0),
  };
  const { projected = null, blended = null } = entry.extraPayday ?? {};
  entry.extraPayday = {
    projected: addMoney(projected, extraPayday)!,
    blended: addMoney(blended, atYearEnd)!,
  };
}

/** A card's field from its group's. Money so far has none; with no figures so far (`ytd` null) every
 *  view is the planned year, as the card's views are. */
export function cardExtraPayday(e: {
  ytd: AccountMoney | null;
  extraPayday?: ExtraPayday;
}): { extraPayday?: ExtraPayday } {
  const { projected, blended } = e.extraPayday ?? {};
  if (!projected || !blended) return {};
  const inCents = (m: AccountMoney) => ({
    contributions: roundToCents(m.contributions),
    employerMatch: roundToCents(m.employerMatch),
  });
  const planned = inCents(projected);
  return {
    extraPayday: e.ytd
      ? { projected: planned, blended: inCents(blended) }
      : { projected: planned, blended: planned, ytd: planned },
  };
}

const NONE: AccountMoney = { contributions: 0, employerMatch: 0 };

/** Cards' extra payday money in a view, by savings group; null when none has any. */
export function extraPaydayByGroup(
  cards: readonly Card[],
  viewMode: ViewMode,
): Record<SavingsGroup, AccountMoney> | null {
  if (!cards.some((c) => c.extraPayday?.[viewMode])) return null;
  const total = (retirement: boolean) =>
    cards
      .filter((c) => isRetirementMoney(c.parentCategory) === retirement)
      .reduce((sum, c) => addMoney(sum, c.extraPayday?.[viewMode])!, NONE);
  return { retirement: total(true), portfolio: total(false) };
}

const both = (m: AccountMoney) => m.contributions + m.employerMatch;

/** A person with a view's cards and totals less their extra payday money. */
export function withoutExtraPayday<
  P extends {
    accountTypes: readonly (Card & {
      views: Record<
        ViewMode,
        { employeeContrib: number; employerMatch: number; totalContrib: number }
      >;
    })[];
    totals: { views: Record<ViewMode, ViewAwareTotals> };
  },
>(person: P, viewMode: ViewMode): P {
  const extra = extraPaydayByGroup(person.accountTypes, viewMode);
  if (!extra) return person;
  const { retirement, portfolio } = extra;
  const t = person.totals.views[viewMode];
  const totals: ViewAwareTotals = {
    ...t,
    retirementWithoutMatch: t.retirementWithoutMatch - retirement.contributions,
    retirementWithMatch: t.retirementWithMatch - both(retirement),
    portfolioWithoutMatch: t.portfolioWithoutMatch - portfolio.contributions,
    portfolioWithMatch: t.portfolioWithMatch - both(portfolio),
    totalWithoutMatch:
      t.totalWithoutMatch - retirement.contributions - portfolio.contributions,
    totalWithMatch: t.totalWithMatch - both(retirement) - both(portfolio),
  };
  const accountTypes = person.accountTypes.map((a) => {
    const money = a.extraPayday?.[viewMode];
    if (!money) return a;
    const v = a.views[viewMode];
    const own = {
      ...v,
      employeeContrib: v.employeeContrib - money.contributions,
      employerMatch: v.employerMatch - money.employerMatch,
      totalContrib: v.totalContrib - both(money),
    };
    return { ...a, views: { ...a.views, [viewMode]: own } };
  });
  const views = { ...person.totals.views, [viewMode]: totals };
  return { ...person, accountTypes, totals: { ...person.totals, views } };
}

type SavingsSide = { all: HouseholdSavings; counted: HouseholdSavings };
/** The dollars of a savings rate reading. */
export type SavingsDollars = {
  withMatch: SavingsSide;
  withoutMatch: SavingsSide;
  extraPayday?: Record<SavingsGroup, AccountMoney> | undefined;
};

/** The savings rate reading with its dollars less their extra payday money. Its rates and shares
 *  stay the year's. */
export function savingsWithoutExtraPayday<R extends SavingsDollars>(
  reading: R,
): R {
  const { extraPayday, withMatch, withoutMatch } = reading;
  if (!extraPayday) return reading;
  const less = (s: HouseholdSavings, extraOf: typeof both) => {
    const groups = s.groups.map((g) => ({
      ...g,
      total: g.total - extraOf(extraPayday[g.group]),
    }));
    return { ...s, groups, total: sumBy(groups, (g) => g.total) };
  };
  const side = (s: SavingsSide, extraOf: typeof both) => ({
    all: less(s.all, extraOf),
    counted: less(s.counted, extraOf),
  });
  return {
    ...reading,
    withMatch: side(withMatch, both),
    withoutMatch: side(withoutMatch, (m) => m.contributions),
  };
}
