/** A past day's balances worked back from a budget app's stored transactions: all of them on
 *  that day, or null. So money moved between them (a debt paid from cash) counts once. */
import {
  buildMortgageInputs,
  computeMortgageBalance,
} from "@/lib/pure/debts/mortgage-balance";
import { unpaidByDate } from "@/lib/pure/debts/debt-balance";
import { isLoanOwedOn, startReached } from "@/lib/pure/debts/loan-dates";
import type { MortgageLoanInput } from "@/lib/pure/debts/mortgage.types";
import { resolveOtherAssetsForYear } from "@/lib/pure/net-worth/historical";
import { homeMarketValue, type Home } from "@/lib/pure/net-worth/home-value";
import { addDays, calendarYear, utcDayOf } from "@/lib/utils/date";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";

/** A budget app's accounts and transactions as last synced. Days are "YYYY-MM-DD". */
type AccountHistory = {
  balances: ReadonlyMap<string, number>;
  transactions: readonly {
    accountId: string;
    date: string;
    amount: number;
    deleted: boolean;
  }[];
  /** The day the balances are from, and the first day the transactions cover. */
  fetchedOn: string;
  coversFrom: string;
};

type Debt = {
  id: number;
  balance: string;
  openedDate: string | null;
  paidOffDate: string | null;
};

/** Which budget accounts feed the household's balances, and the balances none feeds. */
export type LinkedAccounts = {
  history: AccountHistory;
  /** Null: cash is a typed figure. */
  cash: readonly string[] | null;
  creditCards: readonly string[];
  /** Budget account by the debt's or loan's id, and by the asset's name. */
  debts: ReadonlyMap<number, string>;
  loans: ReadonlyMap<number, string>;
  /** The home's; null when none feeds it. */
  home: string | null;
  assets: ReadonlyMap<string, string>;
  debtRows: readonly Debt[];
  typedLiabilities: number;
  loansFedBySimplefin: ReadonlySet<number>;
  assetItems: Parameters<typeof resolveOtherAssetsForYear>[0];
  /** The day each year was closed, whose balances its year-end row holds. */
  closedOn: ReadonlyMap<number, string>;
};

type Loan = Parameters<typeof computeMortgageBalance>[0][number];

type DayInputs = {
  home: Home | null;
  mortgageLoans: Loan[];
  extraPayments: Parameters<typeof computeMortgageBalance>[1];
  todayOtherAssets: number;
  /** The household's day. */
  today: string;
};

type YearEndRow = {
  yearEndDate: string;
  houseValue: string;
  otherAssets: string;
  otherLiabilities: string;
  mortgageBalance: string;
};

/** The balances no budget account feeds, left at the year-end. */
export type YearEndPart = "homeValue" | "otherAssets";

/** One account's balance at the end of `day`; null when its stored history doesn't tell. An
 *  account that starts after `day` can be a new one or one added late, so it doesn't. */
export function balanceOnDay(
  history: AccountHistory,
  accountId: string,
  day: string,
): number | null {
  const balance = history.balances.get(accountId);
  const covered =
    day >= addDays(history.coversFrom, -1) && day <= history.fetchedOn;
  if (balance === undefined || !covered) return null;
  // A transaction dated after the sync isn't in the synced balance.
  const own = history.transactions.filter(
    (t) =>
      t.accountId === accountId && !t.deleted && t.date <= history.fetchedOn,
  );
  const later = own.filter((t) => t.date > day);
  const onDay = roundToCents(balance - sumBy(later, (t) => t.amount));
  const startsLater =
    later.length > 0 && later.length === own.length && onDay === 0;
  return startsLater ? null : onDay;
}

/** The sum, or null when any part is unknown. */
function sumKnown(parts: readonly (number | null)[]): number | null {
  let sum = 0;
  for (const part of parts) {
    if (part === null) return null;
    sum += part;
  }
  return sum;
}

/** What is owed on an account, whichever sign the budget app uses. */
const owedOn = (history: AccountHistory, accountId: string, day: string) => {
  const balance = balanceOnDay(history, accountId, day);
  return balance === null ? null : Math.abs(balance);
};

/** Was the debt owed at the end of `day`? By its own dates: today's pulled balance says nothing
 *  of a past day. */
const isOwedOn = ({ openedDate, paidOffDate }: Debt, day: string) =>
  (openedDate === null || openedDate <= day) &&
  unpaidByDate({ paidOffDate }, day);

/** Does the year-end row hold a debt that nothing dated explains (typed, or deleted since)? The
 *  row holds the debts of its last day, or of the day the year was closed. */
function hasUndatedDebt(accounts: LinkedAccounts, row: YearEndRow): boolean {
  const { history, debts, creditCards } = accounts;
  const { yearEndDate } = row;
  const paidSince = accounts.debtRows.filter(
    (debt) =>
      !debts.has(debt.id) &&
      debt.paidOffDate !== null &&
      isOwedOn(debt, yearEndDate),
  );
  const explainedOn = (day: string) => {
    const linkedDebts = accounts.debtRows.flatMap(
      (debt) => debts.get(debt.id) ?? [],
    );
    const linked = [...creditCards, ...linkedDebts].map((id) =>
      owedOn(history, id, day),
    );
    return (
      sumBy(
        linked.filter((owed) => owed !== null),
        (owed) => owed,
      ) + sumBy(paidSince, (debt) => toNumber(debt.balance))
    );
  };
  const closed = accounts.closedOn.get(calendarYear(yearEndDate));
  const explained = Math.max(
    explainedOn(yearEndDate),
    closed === undefined ? 0 : explainedOn(closed),
  );
  return toNumber(row.otherLiabilities) > roundToCents(explained);
}

/** Cards and the debts list on `day`. An unlinked debt has one entered balance and no
 *  history, so it is known only before it opened and once it is paid. */
function otherLiabilitiesOn(
  accounts: LinkedAccounts,
  row: YearEndRow,
  day: string,
): number | null {
  if (accounts.typedLiabilities > 0 || hasUndatedDebt(accounts, row))
    return null;
  return sumKnown([
    ...accounts.creditCards.map((id) => owedOn(accounts.history, id, day)),
    ...accounts.debtRows.map((debt) => {
      if (!isOwedOn(debt, day)) return 0;
      const linked = accounts.debts.get(debt.id);
      return linked === undefined
        ? null
        : owedOn(accounts.history, linked, day);
    }),
  ]);
}

const endOf = (day: string) => new Date(`${day}T23:59:59`);

/** Is the loan first owed after the year-end row's day? */
const startsAfterYearEnd = (
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
  { yearEndDate }: YearEndRow,
) => !startReached(loan, loans, endOf(yearEndDate));

/** The mortgages on `day`: a linked loan from its budget account, any other from its schedule.
 *  Null when a loan's feed or an extra payment says the schedule isn't that day's balance. */
function mortgageOn(
  accounts: LinkedAccounts,
  { mortgageLoans, extraPayments }: DayInputs,
  row: YearEndRow,
  day: string,
): number | null {
  const { loanInputs, extras } = buildMortgageInputs(
    mortgageLoans,
    extraPayments,
  );
  if (
    toNumber(row.mortgageBalance) > 0 &&
    loanInputs.every((l) => startsAfterYearEnd(l, loanInputs, row))
  )
    return null;
  const endOfDay = endOf(day);
  const dayOfMonth = Number(day.slice(8));
  const loansOnDay: Loan[] = [];
  for (const [i, loan] of mortgageLoans.entries()) {
    const input = loanInputs[i]!;
    const isOwed = isLoanOwedOn(input, loanInputs, endOfDay);
    const linked = accounts.loans.get(loan.id);
    let apiBalance: string | null = null;
    if (isOwed && linked !== undefined) {
      const owed = owedOn(accounts.history, linked, day);
      // An inactive loan's figure is its schedule's, whatever its account says.
      if (owed === null || !loan.isActive) return null;
      apiBalance = String(owed);
    } else if (isOwed) {
      // The schedule counts an extra payment on the month's payment day, not its own.
      const isOnTheOtherSide = extras.some(
        (extra) =>
          extra.loanId === loan.id &&
          utcDayOf(extra.date).slice(0, 7) === day.slice(0, 7) &&
          extra.date.getUTCDate() <= dayOfMonth !==
            input.startDate.getUTCDate() <= dayOfMonth,
      );
      if (isOnTheOtherSide || accounts.loansFedBySimplefin.has(loan.id))
        return null;
    }
    loansOnDay.push({
      ...loan,
      apiBalance,
      apiBalanceDate: apiBalance === null ? null : day,
    });
  }
  return computeMortgageBalance(loansOnDay, extraPayments, endOfDay);
}

/** The home on `day`: its budget account's value, else the year-end's. Null when an unlinked
 *  home was bought or sold since, as cash and its loan would then be from another day. */
function homeOn(
  accounts: LinkedAccounts,
  { home, mortgageLoans }: DayInputs,
  row: YearEndRow,
  day: string,
): { value: number; isLinked: boolean } | null {
  if (home && accounts.home !== null) {
    const value = balanceOnDay(accounts.history, accounts.home, day);
    return value === null ? null : { value, isLinked: true };
  }
  const atYearEnd = toNumber(row.houseValue);
  const { loanInputs } = buildMortgageInputs(mortgageLoans, []);
  const wasBoughtOrSold =
    atYearEnd > 0 !== homeMarketValue(home) > 0 ||
    loanInputs.some(
      (l) =>
        l.refinancedFromId === undefined &&
        startsAfterYearEnd(l, loanInputs, row),
    );
  return wasBoughtOrSold ? null : { value: atYearEnd, isLinked: false };
}

/** Other assets on `day`: the year-end's total, each linked item moved on to its own balance
 *  that day; `hasUnlinked`: some of it is in no linked item. Null when only one of the year-end
 *  and today has any such, so it was bought, sold or linked on an unknown day since. */
function otherAssetsOn(
  accounts: LinkedAccounts,
  { todayOtherAssets, today }: DayInputs,
  row: YearEndRow,
  day: string,
): { total: number; hasUnlinked: boolean } | null {
  const names = [...accounts.assets.keys()];
  const recorded = (year: number) =>
    sumBy(
      resolveOtherAssetsForYear(accounts.assetItems, year).items.filter((i) =>
        names.includes(i.name),
      ),
      (i) => i.value,
    );
  const linked = sumKnown(
    [...accounts.assets.values()].map((id) => {
      const balance = balanceOnDay(accounts.history, id, day);
      return balance === null ? null : Math.max(0, balance);
    }),
  );
  if (linked === null) return null;
  const unlinked = roundToCents(
    toNumber(row.otherAssets) - recorded(calendarYear(row.yearEndDate)),
  );
  const unlinkedToday = roundToCents(
    todayOtherAssets - recorded(calendarYear(today)),
  );
  const wereBoughtSoldOrLinked = unlinked > 0 !== unlinkedToday > 0;
  return wereBoughtSoldOrLinked
    ? null
    : { total: unlinked + linked, hasUnlinked: unlinked !== 0 };
}

/** The balances at the end of `day`, beside `row`, the year-end before it. Null when any debt,
 *  cash or linked balance isn't known then, so the year-end's stand together. */
export function linkedBalancesOn(
  accounts: LinkedAccounts,
  inputs: DayInputs,
  row: YearEndRow,
  day: string,
) {
  const cash =
    accounts.cash &&
    sumKnown(
      accounts.cash.map((id) => balanceOnDay(accounts.history, id, day)),
    );
  const otherLiabilities = otherLiabilitiesOn(accounts, row, day);
  const mortgageBalance = mortgageOn(accounts, inputs, row, day);
  const home = homeOn(accounts, inputs, row, day);
  const otherAssets = otherAssetsOn(accounts, inputs, row, day);
  if (
    cash === null ||
    otherLiabilities === null ||
    mortgageBalance === null ||
    home === null ||
    otherAssets === null
  )
    return null;
  const yearEndParts: YearEndPart[] = [];
  if (!home.isLinked && home.value !== 0) yearEndParts.push("homeValue");
  if (otherAssets.hasUnlinked) yearEndParts.push("otherAssets");
  return {
    cash,
    otherLiabilities,
    mortgageBalance,
    home,
    otherAssets: otherAssets.total,
    yearEndParts,
  };
}
