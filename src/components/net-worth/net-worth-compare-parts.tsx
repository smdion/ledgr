import { formatCurrency, formatDate } from "@/lib/utils/format";
import {
  comparisonBalancesNote,
  NOT_RECORDED_LABEL,
} from "@/lib/config/display-labels";
import type { RouterOutputs } from "@/lib/trpc";

type Comparison = RouterOutputs["netWorth"]["computeComparison"];

/** How each kind of row looks; `zeroIsGain` shows no change as a gain. */
const ROW_LOOK = {
  category: {
    row: "py-1 text-sm",
    label: "text-muted",
    amount: "text-faint",
    delta: "font-medium",
    zeroIsGain: false,
  },
  taxType: {
    row: "py-0.5 text-sm",
    label: "text-muted text-xs",
    amount: "text-faint",
    delta: "text-xs font-medium",
    zeroIsGain: false,
  },
  total: {
    row: "border-t py-1 text-sm font-semibold",
    label: "text-primary",
    amount: "text-muted",
    delta: "",
    zeroIsGain: true,
  },
};

const money = (amount: number | null) =>
  amount === null ? NOT_RECORDED_LABEL : formatCurrency(amount);

/** One compared date: its net worth, and the dates its figures come from. */
export function ComparePoint({ point }: { point: Comparison["from"] }) {
  return (
    <div className="text-center">
      <p className="text-muted mb-1 text-xs">
        {formatDate(point.date, "medium")}
      </p>
      <p className="text-primary text-lg font-semibold">
        {money(point.netWorth)}
      </p>
      {point.snapshotDate && point.snapshotDate !== point.date && (
        <p className="text-caption text-faint">
          Snapshot: {formatDate(point.snapshotDate, "medium")}
        </p>
      )}
      <p className="text-caption text-faint">
        {comparisonBalancesNote(point.balancesFrom)}
      </p>
    </div>
  );
}

/** One compared amount: both dates' figures, and the change. */
export function CompareRow({
  row,
  kind,
}: {
  row: Comparison["categories"][number];
  kind: keyof typeof ROW_LOOK;
}) {
  const look = ROW_LOOK[kind];
  const { delta } = row;
  const isGain =
    delta !== null && (delta > 0 || (delta === 0 && look.zeroIsGain));
  let tone = "text-faint";
  if (isGain) tone = "text-green-600";
  else if (delta !== null && delta < 0) tone = "text-red-600";
  return (
    <div className={`flex items-center justify-between ${look.row}`}>
      <span className={look.label}>{row.label}</span>
      <div className="flex items-center gap-4">
        <span className={`${look.amount} w-24 text-right text-xs`}>
          {money(row.from)}
        </span>
        <span className="text-faint text-xs">-&gt;</span>
        <span className={`${look.amount} w-24 text-right text-xs`}>
          {money(row.to)}
        </span>
        <span className={`w-24 text-right ${look.delta} ${tone}`}>
          {isGain ? "+" : ""}
          {money(delta)}
        </span>
      </div>
    </div>
  );
}
