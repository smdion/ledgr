"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { formatPercent } from "@/lib/utils/format";
import { RETURN_CAPITAL_NOTES } from "@/lib/config/display-labels/performance-tips";
import {
  returnCapitalState,
  type YearFlows,
} from "@/lib/pure/investments/return-capital";

const LEFT_OUT = " Linked returns leave this year out.";

/** A row's return % (a dash for no figure), with a note when its capital
 *  isn't above zero; `linked` says whether linked returns read this row. */
export function ReturnFigure({
  row,
  linked = true,
}: {
  row: YearFlows & { annualReturnPct: number | null };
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
    </>
  );
}
