"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { formatPercent } from "@/lib/utils/format";
import {
  RETURN_CAPITAL_NOTES,
  returnTimingSays,
  type ReturnTiming,
} from "@/lib/config/display-labels/performance-tips";
import {
  returnCapitalState,
  type YearFlows,
} from "@/lib/pure/investments/return-capital";

const LEFT_OUT = " Linked returns leave this year out.";

/** The small line under a return: timing matters, or isn't known. */
function TimingLine({
  timing,
  shown,
}: {
  timing: ReturnTiming;
  shown: number;
}) {
  const { label, figure, tip } = returnTimingSays(timing, shown);
  return (
    <span className="text-caption text-muted block font-normal whitespace-nowrap">
      {label}
      <HelpTip text={tip} />
      {figure && <span className="block">{figure}</span>}
    </span>
  );
}

/** A row's return % (a dash for no figure), with a note when its capital isn't above zero,
 *  and its timing line; `linked` says whether linked returns read this row. */
export function ReturnFigure({
  row,
  linked = true,
}: {
  row: YearFlows & {
    annualReturnPct: number | null;
    timing?: ReturnTiming | null;
  };
  linked?: boolean;
}) {
  const state = returnCapitalState(row);
  return (
    <>
      {row.annualReturnPct === null
        ? "—"
        : formatPercent(row.annualReturnPct, 1)}
      {state !== "measured" && (
        <HelpTip
          text={RETURN_CAPITAL_NOTES[state] + (linked ? LEFT_OUT : "")}
        />
      )}
      {row.timing && row.annualReturnPct !== null && (
        <TimingLine timing={row.timing} shown={row.annualReturnPct} />
      )}
    </>
  );
}
