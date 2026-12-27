"use client";

import React from "react";
import { formatCurrency } from "@/lib/utils/format";
import { gainLossTextColor } from "@/lib/utils/colors";
import { ReturnFigure } from "./return-figure";
import { GainsBehindLine } from "./row-difference";
import type { AccountRow } from "./types";
import { rollupFlows } from "@/lib/pure/investments/return-capital";
import type { ReturnTiming } from "@/lib/config/display-labels/performance-tips";

type FilteredYearRow = {
  year: number;
  beginBal: number;
  contribs: number;
  gainLoss: number;
  endBal: number;
  employer: number;
  distributions: number;
  fees: number;
  rollovers: number;
  returnPct: number | null;
  timing?: ReturnTiming | null;
  /** The accounts it sums. */
  accounts?: readonly Pick<AccountRow, "gainsBehind">[];
};

/**
 * Read-only per-year table for an ad hoc account selection: the custom filter isn't a stored
 * category, so there's no lifetime or edit machinery.
 */
export function FilteredAccountTable({ rows }: { rows: FilteredYearRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-muted py-4 text-center text-sm">
        No performance data for the selected accounts and years.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted border-b text-left">
            <th className="py-2 pr-3 font-medium">Year</th>
            <th className="py-2 pr-3 text-right font-medium">Beginning</th>
            <th className="py-2 pr-3 text-right font-medium">Contributions</th>
            <th className="py-2 pr-3 text-right font-medium">Gain/Loss</th>
            <th className="py-2 pr-3 text-right font-medium">Ending</th>
            <th className="py-2 text-right font-medium">Return</th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.year} className="border-subtle border-b">
              <td className="text-primary py-1.5 pr-3 font-medium">
                {r.year}
                {r.accounts && <GainsBehindLine accounts={r.accounts} />}
              </td>
              <td className="text-secondary py-1.5 pr-3 text-right tabular-nums">
                {formatCurrency(r.beginBal)}
              </td>
              <td className="text-secondary py-1.5 pr-3 text-right tabular-nums">
                {formatCurrency(r.contribs)}
              </td>
              <td
                className={`py-1.5 pr-3 text-right font-medium tabular-nums ${gainLossTextColor(r.gainLoss, "good")}`}
              >
                {formatCurrency(r.gainLoss)}
              </td>
              <td className="text-primary py-1.5 pr-3 text-right font-semibold tabular-nums">
                {formatCurrency(r.endBal)}
              </td>
              <td
                className={`py-1.5 text-right font-medium tabular-nums ${
                  r.returnPct === null
                    ? "text-faint"
                    : gainLossTextColor(r.returnPct, "good")
                }`}
              >
                <ReturnFigure
                  row={{
                    ...rollupFlows(r),
                    annualReturnPct: r.returnPct,
                    timing: r.timing,
                  }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
