"use client";

import { FIGURE_TILE_BOX, FigureTile } from "@/components/ui/figure-tile";
import {
  formatCurrency,
  formatPercent,
  TILE_MONEY_DECIMALS,
} from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import { overUnderTextColor, STATUS_COLORS } from "@/lib/utils/colors";
import {
  LEFT_OVER_BAND_WORD,
  leftOverBand,
  type LeftOverBand,
} from "@/lib/config/display-labels/expenses-left-over";

/** Money in a summary tile: whole dollars (the tables keep cents). */
const tileMoney = (amount: number) =>
  formatCurrency(amount, TILE_MONEY_DECIMALS);

/** The Left Over band's status colour; its word is shown beside it. */
const BAND_TONE: Record<LeftOverBand, "green" | "amber" | "red"> = {
  strong: "green",
  thin: "amber",
  short: "red",
};

/** The Expenses summary's four tiles: this month's net income, budget,
 *  spending and the share of net income left over. */
export function ExpenseSummaryTiles({
  income,
  extra,
  totalBudgeted,
  totalActual,
  noIncomeNote,
}: {
  income: number | null;
  extra: number;
  totalBudgeted: number;
  totalActual: number;
  noIncomeNote: string;
}) {
  const hasIncome = income !== null && income > 0;
  const share = hasIncome ? safeDivide(income - totalActual, income, 0) : 0;
  const band = hasIncome ? leftOverBand(share) : null;
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <SummaryCard
        label="Monthly Net Income"
        value={income === null ? "—" : tileMoney(income)}
        sub={
          extra > 0
            ? `includes ${tileMoney(extra)} extra paycheck`
            : "from paycheck"
        }
        color="text-primary"
      />
      <SummaryCard
        label="Total Budgeted"
        value={tileMoney(totalBudgeted)}
        sub="this month"
        color="text-primary"
      />
      <SummaryCard
        label="Actual Spending"
        value={tileMoney(totalActual)}
        sub={totalActual > totalBudgeted ? "over budget" : "under budget"}
        color={overUnderTextColor(totalActual - totalBudgeted)}
      />
      <SummaryCard
        label="Left Over After Spending"
        value={hasIncome ? formatPercent(share, 1) : "—"}
        word={band && LEFT_OVER_BAND_WORD[band]}
        sub={
          income === null
            ? noIncomeNote
            : `${tileMoney(Math.max(0, income - totalActual))} left over`
        }
        color={band ? STATUS_COLORS[BAND_TONE[band]].text : "text-primary"}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  word,
  sub,
  color,
}: {
  label: string;
  value: string;
  /** A word beside a status-coloured value, so colour is not its only signal. */
  word?: string | null;
  sub: string;
  color: string;
}) {
  return (
    <div className={FIGURE_TILE_BOX}>
      <FigureTile name={label} tip={null} note={sub}>
        <span className={color}>
          {value}
          {word && <span className="ml-1.5 text-sm font-medium">{word}</span>}
        </span>
      </FigureTile>
    </div>
  );
}
