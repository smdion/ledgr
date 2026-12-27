import { formatCurrency, formatDate } from "@/lib/utils/format";
import {
  COMPARISON_BASIS_NOTES,
  COMPARISON_DAYS_DIFFER_NOTE,
  comparisonBalancesNote,
  NOT_RECORDED_LABEL,
  taxTypeLabel,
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
        {comparisonBalancesNote(point.balancesFrom, (day) =>
          formatDate(day, "medium"),
        )}
      </p>
    </div>
  );
}

/** Where the compared figures come from; `daysDiffer` when a date's balances
 *  and investments aren't from one day. */
export function CompareNotes({ daysDiffer }: { daysDiffer: boolean }) {
  return (
    <div className="text-caption text-faint border-subtle space-y-0.5 border-t pt-2">
      {daysDiffer && (
        <p className="text-muted">{COMPARISON_DAYS_DIFFER_NOTE}</p>
      )}
      {COMPARISON_BASIS_NOTES.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </div>
  );
}

/** One compared amount: both dates' figures, and the change. On a phone the
 *  figures go on their own line, under the label and the change. */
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
    <div className={`flex flex-wrap items-center gap-x-4 ${look.row}`}>
      <span className={`${look.label} flex-1`}>
        {kind === "taxType" ? taxTypeLabel(row.label) : row.label}
      </span>
      <div className="order-last flex w-full items-center justify-end gap-4 sm:order-none sm:w-auto">
        <span className={`${look.amount} min-w-24 text-right text-xs`}>
          {money(row.from)}
        </span>
        <span className="text-faint text-xs whitespace-nowrap">-&gt;</span>
        <span className={`${look.amount} min-w-24 text-right text-xs`}>
          {money(row.to)}
        </span>
      </div>
      <span className={`min-w-24 text-right ${look.delta} ${tone}`}>
        {isGain ? "+" : ""}
        {money(delta)}
      </span>
    </div>
  );
}
