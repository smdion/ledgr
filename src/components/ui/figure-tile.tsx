import type { ReactNode } from "react";
import { formatCurrency, TILE_MONEY_DECIMALS } from "@/lib/utils/format";

/** A boxed figure's frame, no shadow (the Retirement headline cards). */
export const FIGURE_TILE_BOX =
  "border-subtle bg-surface-primary/40 flex flex-col rounded-lg border px-3 py-2.5";
/** A figure's name: an uppercase caption in text-muted. */
export const FIGURE_TILE_LABEL =
  "text-caption text-muted flex items-center gap-0.5 font-medium tracking-wide uppercase";

/** One bare figure (KpiCard is the boxed one): its name and "?", one value
 *  (a number, a date or age, or a one- or two-word state) and a note.
 *  `money` shows an amount in whole dollars. */
export function FigureTile({
  name,
  tip,
  note,
  money,
  children,
}: {
  name: string;
  tip: ReactNode;
  note: ReactNode;
  money?: number;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-[7rem]">
      <div className={FIGURE_TILE_LABEL}>
        {name}
        {tip}
      </div>
      <div className="text-primary text-xl leading-7 font-semibold tabular-nums">
        {money === undefined
          ? children
          : formatCurrency(money, TILE_MONEY_DECIMALS)}
      </div>
      <div className="text-caption text-muted">{note}</div>
    </div>
  );
}
