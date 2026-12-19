/** Net worth at two dates, and the change between them. */
import { safeDivide, sumBy } from "@/lib/utils/math";

type ComparisonPoint = {
  date: string;
  snapshotDate: string | null;
  portfolioTotal: number;
  portfolioByTaxType: Record<string, number>;
  homeValue: number;
  cash: number;
  otherAssets: number;
  mortgageBalance: number;
  otherLiabilities: number;
  netWorth: number;
};

/** A debt as an amount taken away; `0 -` keeps a $0 debt from reading -$0.00. */
const owed = (balance: number) => 0 - balance;

/** The change between two dates: in net worth, per category, and in the
 *  portfolio per tax type. */
export function compareNetWorth(from: ComparisonPoint, to: ComparisonPoint) {
  const absoluteChange = to.netWorth - from.netWorth;
  const row = (label: string, read: (p: ComparisonPoint) => number) => ({
    label,
    from: read(from),
    to: read(to),
    delta: read(to) - read(from),
  });
  const taxTypes = new Set([
    ...Object.keys(from.portfolioByTaxType),
    ...Object.keys(to.portfolioByTaxType),
  ]);
  return {
    from,
    to,
    absoluteChange,
    percentChange: safeDivide(absoluteChange, Math.abs(from.netWorth), 0),
    categories: [
      row("Investment Portfolio", (p) => p.portfolioTotal),
      row("Home Value", (p) => p.homeValue),
      row("Cash", (p) => p.cash),
      row("Other Assets", (p) => p.otherAssets),
      row("Mortgage", (p) => owed(p.mortgageBalance)),
      row("Other Liabilities", (p) => owed(p.otherLiabilities)),
    ],
    portfolioBreakdown: Array.from(taxTypes).map((taxType) =>
      row(taxType, (p) =>
        sumBy(
          Object.entries(p.portfolioByTaxType).filter(([t]) => t === taxType),
          ([, amount]) => amount,
        ),
      ),
    ),
  };
}
