/**
 * Spending at one merchant per calendar year, as one reading: the Expenses page's search. A
 * transaction's lines count as the Expenses comparison counts them (spendingPlace), so
 * transfers and income stay out and refunds net.
 */
import {
  MERCHANT_SPENDING_SENTENCES as SAYS,
  type OlderFailure,
} from "@/lib/config/display-labels/merchant-spending";
import {
  SYNCED_TRANSACTION_YEARS,
  type BudgetApiService,
} from "@/lib/config/budget-apps";
import type { CalendarDate } from "@/lib/utils/calendar-date";
import { roundToCents, sumBy } from "@/lib/utils/math";
import {
  firstSpendingDay,
  spendingPlace,
  type SpendCategoryGroup,
} from "./category-spend";
import { transactionLines, type SyncedTransaction } from "./transaction-lines";

/** The most calendar years a search looks back, this year included. */
export const MERCHANT_LOOKBACK_YEARS = 10;

/** The longest merchant name a search takes. */
export const MERCHANT_SEARCH_MAX = 80;

/** The first calendar year a search made in `thisYear` can reach. */
export function oldestSearchYear(thisYear: number): number {
  return thisYear - MERCHANT_LOOKBACK_YEARS + 1;
}

/** The years a search can ask for beyond the synced ones, newest first. */
export function earlierSearchYears(thisYear: number): number[] {
  const newest = thisYear - SYNCED_TRANSACTION_YEARS;
  return yearsFrom(oldestSearchYear(thisYear), newest).reverse();
}

export type PayeeTransaction = SyncedTransaction & { payeeName: string | null };

/** Letters and digits only, lower case: "chick fil a" finds "Chick-fil-A #12". */
export function merchantKey(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** A search needs two letters or digits; fewer would match nearly every payee. */
export function merchantSearchable(text: string): boolean {
  return merchantKey(text).length >= 2;
}

type Totals = { spent: number; count: number };

/** Per year in `years`, newest first: what the transactions whose payee holds `search` spent
 *  (outflows less refunds, money out positive) and how many there were. */
export function merchantSpend(
  transactions: readonly PayeeTransaction[],
  search: string,
  years: readonly number[],
  groups: readonly SpendCategoryGroup[],
  excludedNames: ReadonlySet<string>,
) {
  const key = merchantKey(search);
  const placeOf = spendingPlace(groups, excludedNames);
  const byYear = new Map<number, Totals>(
    years.map((y) => [y, { spent: 0, count: 0 }]),
  );
  for (const t of transactions) {
    const totals = byYear.get(Number(t.date.slice(0, 4)));
    if (!key || !totals || !t.payeeName) continue;
    if (!merchantKey(t.payeeName).includes(key)) continue;
    const lines = transactionLines([t]).filter((line) => placeOf(line));
    if (!lines.length) continue;
    const spent = -sumBy(lines, (line) => line.amount);
    totals.spent += spent;
    totals.count += 1;
  }
  return [...byYear]
    .map(([year, t]) => ({
      year,
      spent: roundToCents(t.spent),
      count: t.count,
    }))
    .sort((a, b) => b.year - a.year);
}

type Source = "cached" | "fetched";
type Verdict = "found" | "noneFound" | "noBudgetApp" | "notSynced";

export type MerchantSpendingReading = {
  topic: "merchantSpending";
  /** Where the oldest year searched came from: the synced cache, or fetched for this search. */
  leads: Source | "none";
  verdict: { kind: Verdict };
  when: null;
  sentence: string;
  /** The budget app searched; null with none connected. */
  service: BudgetApiService | null;
  /** The first and last day searched. */
  from: CalendarDate | null;
  through: CalendarDate | null;
  /** Why earlier years asked for weren't searched; null when none were asked for, or all were. */
  olderFailed: OlderFailure | null;
  /** The day of the budget app's first spending in what was read; years before it are
   *  missing, not $0. Null when the app held no spending at all. */
  historyFrom: string | null;
  /** `spent` and `count` are null for a year before the app's history. */
  years: {
    year: number;
    spent: number | null;
    count: number | null;
    source: Source;
  }[];
};

/** The cached transactions from `from`, synced on `through`; older ones fetched for this search
 *  from their own `from`, or why they couldn't be. */
export type Searched = {
  search: string;
  service: BudgetApiService;
  groups: readonly SpendCategoryGroup[];
  excludedNames: ReadonlySet<string>;
  cached: {
    transactions: readonly PayeeTransaction[];
    from: CalendarDate;
    through: CalendarDate;
  };
  older:
    | { transactions: readonly PayeeTransaction[]; from: CalendarDate }
    | { failed: OlderFailure }
    | null;
};

const yearOf = (day: string) => Number(day.slice(0, 4));
const yearsFrom = (first: number, last: number) =>
  Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);

const absent = (
  kind: Verdict,
  sentence: string,
  service: BudgetApiService | null,
) => ({
  topic: "merchantSpending" as const,
  leads: "none" as const,
  verdict: { kind },
  when: null,
  sentence,
  service,
  from: null,
  through: null,
  olderFailed: null,
  historyFrom: null,
  years: [],
});

/** The transactions a request reads: the synced ones through the sync day, and the fetched ones
 *  from before the synced years, so none counts twice. */
export function transactionsRead<T extends PayeeTransaction>(
  cached: {
    transactions: readonly T[];
    from: CalendarDate;
    through: CalendarDate;
  },
  older: { transactions: readonly T[] } | { failed: OlderFailure } | null,
): T[] {
  const fetched = older && "transactions" in older ? older.transactions : [];
  return [
    ...cached.transactions.filter((t) => t.date <= cached.through),
    ...fetched.filter((t) => t.date < cached.from),
  ];
}

/** The reading: no budget app, an app not synced yet, or the search over the cached years and
 *  any older years fetched for it. Only days from `from` through the sync day are read. */
export function merchantSpendingReadingOf(
  input:
    { service: null } | { service: BudgetApiService; cached: null } | Searched,
): MerchantSpendingReading {
  const { service } = input;
  if (service === null) return absent("noBudgetApp", SAYS.noBudgetApp, null);
  if (input.cached === null)
    return absent("notSynced", SAYS.notSynced(service), service);
  const { cached, older } = input;
  const fetched = older && "from" in older ? older : null;
  const from = fetched?.from ?? cached.from;
  const olderFailed = older && "failed" in older ? older.failed : null;
  const read = transactionsRead(cached, older);
  const historyFrom = firstSpendingDay(
    read,
    spendingPlace(input.groups, input.excludedNames),
  );
  // A year before the app's first spending has no data to search: missing, never $0.
  const beforeHistory = (year: number) =>
    historyFrom === null || year < yearOf(historyFrom);
  const found = merchantSpend(
    read,
    input.search,
    yearsFrom(yearOf(from), yearOf(cached.through)),
    input.groups,
    input.excludedNames,
  ).map((y) =>
    beforeHistory(y.year) ? { year: y.year, spent: null, count: null } : y,
  );
  const count = sumBy(
    found.flatMap((y) => (y.count === null ? [] : [y.count])),
    (n) => n,
  );
  return {
    topic: "merchantSpending",
    leads: fetched ? "fetched" : "cached",
    verdict: { kind: count ? "found" : "noneFound" },
    when: null,
    sentence: SAYS.searched({
      service,
      count,
      from,
      through: cached.through,
      olderFailed,
      historyFrom,
      missingYears: found.some((y) => y.spent === null),
    }),
    service,
    from,
    through: cached.through,
    olderFailed,
    historyFrom,
    years: found.map((y) => ({
      ...y,
      source: y.year < yearOf(cached.from) ? "fetched" : "cached",
    })),
  };
}
