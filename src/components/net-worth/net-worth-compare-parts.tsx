import { formatCurrency, formatDate } from "@/lib/utils/format";
import type { RouterOutputs } from "@/lib/trpc";

type Comparison = RouterOutputs["netWorth"]["computeComparison"];

/** How each kind of row looks; `zero` is the tone of no change. */
const ROW_LOOK = {
  category: {
    row: "py-1 text-sm",
    label: "text-muted",
    amount: "text-faint",
    delta: "font-medium",
    zero: "text-faint",
  },
  taxType: {
    row: "py-0.5 text-sm",
    label: "text-muted text-xs",
    amount: "text-faint",
    delta: "text-xs font-medium",
    zero: "text-faint",
  },
  total: {
    row: "border-t py-1 text-sm font-semibold",
    label: "text-primary",
    amount: "text-muted",
    delta: "",
    zero: "text-green-600",
  },
};

/** One compared date: its net worth, and the snapshot it reads. */
export function ComparePoint({ point }: { point: Comparison["from"] }) {
  return (
    <div className="text-center">
      <p className="text-muted mb-1 text-xs">
        {formatDate(point.date, "medium")}
      </p>
      <p className="text-primary text-lg font-semibold">
        {formatCurrency(point.netWorth)}
      </p>
      {point.snapshotDate && point.snapshotDate !== point.date && (
        <p className="text-caption text-faint">
          Snapshot: {formatDate(point.snapshotDate, "medium")}
        </p>
      )}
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
  const tone =
    delta === 0 ? look.zero : delta > 0 ? "text-green-600" : "text-red-600";
  return (
    <div className={`flex items-center justify-between ${look.row}`}>
      <span className={look.label}>{row.label}</span>
      <div className="flex items-center gap-4">
        <span className={`${look.amount} w-24 text-right text-xs`}>
          {formatCurrency(row.from)}
        </span>
        <span className="text-faint text-xs">-&gt;</span>
        <span className={`${look.amount} w-24 text-right text-xs`}>
          {formatCurrency(row.to)}
        </span>
        <span className={`w-24 text-right ${look.delta} ${tone}`}>
          {tone === "text-green-600" ? "+" : ""}
          {formatCurrency(delta)}
        </span>
      </div>
    </div>
  );
}
