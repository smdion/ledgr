/** The rows of two years' spending: any net amount as a row, and the month, merchant and
 *  biggest-change rows. They count the days and lines the category rows count. */
import type { SpendMonths } from "@/lib/config/display-labels/year-compare-spending";
import {
  compareMoney,
  type CompareRow,
} from "@/lib/pure/net-worth/year-compare";
import { MONTH_NAMES_SHORT } from "@/lib/utils/format";
import { roundToCents, sumBy } from "@/lib/utils/math";
import {
  categorySpend,
  spendingPlace,
  type SpendCategoryGroup,
} from "./category-spend";
import { merchantKey, type PayeeTransaction } from "./merchant-spend";
import {
  bySide,
  spendWindow,
  type BySide,
  type SpendHistory,
} from "./spend-window";
import { transactionLines } from "./transaction-lines";

const MOVERS_SHOWN = 5;
const MERCHANTS_SHOWN = 10;

/** What the rows count: the transactions, and each year's months, null for a year not held. */
type Counted = {
  read: readonly PayeeTransaction[];
  years: BySide<number>;
  months: BySide<SpendMonths | null>;
  groups: readonly SpendCategoryGroup[];
  excludedNames: ReadonlySet<string>;
};
/** The budget app's data, with the transactions and months the comparison counts. */
export function countedIn(h: SpendHistory) {
  const window = spendWindow(h);
  const months = bySide((side) => {
    const is = window.held[side];
    return typeof is === "string" ? null : is;
  });
  return { ...h, ...window, months };
}

/** Net amounts, outflows negative, in the earlier and the later year. */
type Net = { prior: number; current: number };

/** The days of `year` in the months compared; an empty range for a year not held. */
const daysOf = (year: number, months: SpendMonths | null) => {
  if (!months) return { start: "", end: "" };
  const month = (m: number) => `${year}-${String(m).padStart(2, "0")}`;
  return { start: `${month(months.from)}-01`, end: `${month(months.to)}-31` };
};
const periodsOf = ({ years, months }: Counted) => ({
  current: daysOf(years.later, months.later),
  prior: daysOf(years.earlier, months.earlier),
});

/** Each category's and the total's net amounts in both years. */
export const spendIn = (c: Counted) =>
  categorySpend(c.read, periodsOf(c), c.groups, c.excludedNames);

/** A row of net amounts as money spent, null where a year isn't held. */
export const spendRow = (
  { months }: Counted,
  name: string,
  label: string,
  net: Net,
): CompareRow =>
  compareMoney(name, label, {
    earlier: months.earlier && 0 - net.prior,
    later: months.later && 0 - net.current,
  });

/** The rows that changed most, up or down. */
export const biggestMovers = (rows: readonly CompareRow[]): CompareRow[] =>
  rows
    .flatMap((row) => (row.change ? [{ row, by: Math.abs(row.change) }] : []))
    .sort((a, b) => b.by - a.by)
    .slice(0, MOVERS_SHOWN)
    .map(({ row }) => row);

/** Each month compared, both years' spending in it. */
export function monthRows(c: Counted): CompareRow[] {
  const shown = c.months.later ?? c.months.earlier;
  if (!shown) return [];
  return MONTH_NAMES_SHORT.flatMap((label, i) => {
    const month = i + 1;
    if (month < shown.from || month > shown.to) return [];
    const one = { from: month, to: month };
    const months = bySide((side) => c.months[side] && one);
    return [spendRow(c, label, label, spendIn({ ...c, months }).total)];
  });
}

/** The payees with the most spent in either year, most first. A payee is one row however the app
 *  spaces or capitalizes it, under its latest spelling. */
export function merchantRows(c: Counted): CompareRow[] {
  const periods = periodsOf(c);
  const placeOf = spendingPlace(c.groups, c.excludedNames);
  const found = new Map<string, Net & { label: string; date: string }>();
  for (const { payeeName, ...t } of c.read) {
    const side = (["current", "prior"] as const).find(
      (p) => t.date >= periods[p].start && t.date <= periods[p].end,
    );
    const lines = transactionLines([t]).filter((line) => placeOf(line));
    if (!payeeName || !side || !lines.length) continue;
    const key = merchantKey(payeeName) || payeeName;
    const m = found.get(key) ?? { label: "", date: "", current: 0, prior: 0 };
    m[side] += sumBy(lines, (line) => line.amount);
    const latest = t.date >= m.date && { label: payeeName, date: t.date };
    found.set(key, { ...m, ...latest });
  }
  return [...found]
    .map(([key, { label, prior, current }]) => {
      const net = {
        prior: roundToCents(prior),
        current: roundToCents(current),
      };
      return { key, label, net, most: Math.max(-net.prior, -net.current) };
    })
    .filter(({ most }) => most > 0)
    .sort((a, b) => b.most - a.most)
    .slice(0, MERCHANTS_SHOWN)
    .map(({ key, label, net }) => spendRow(c, key, label, net));
}
