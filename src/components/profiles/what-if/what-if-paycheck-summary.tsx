"use client";

/**
 * Net take-home callout for the What-If Paycheck step, per person and household, in the header's
 * view: the regular pay on Paycheck's year panel. The caller passes the real pay for Year to date.
 */

import { soFarLabel, VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { formatCurrency } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import type { PaycheckPersonView } from "@/lib/hooks/use-paycheck-person-views";

export function WhatIfPaycheckSummary({
  views,
  viewMode,
  pickedYear,
}: {
  views: Pick<PaycheckPersonView, "person" | "years">[];
  viewMode: ViewMode;
  pickedYear: number | undefined;
}) {
  if (views.length === 0) return null;

  const netOf = (d: (typeof views)[number]) => d.years[viewMode].net;
  const checksOf = (d: (typeof views)[number]) => {
    const count = sumBy(d.years[viewMode].checks, (c) => c.count);
    return `${count} ${count === 1 ? "check" : "checks"}`;
  };
  const isSoFar = viewMode === "ytd";

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
      {isSoFar && <span className="text-faint">{soFarLabel(pickedYear)}</span>}
      {views.map((d) => (
        <span key={d.person.id}>
          <span className="text-faint">{d.person.name} net: </span>
          <span className="font-semibold">{formatCurrency(netOf(d))}</span>
          <span className="text-faint"> on {checksOf(d)}</span>
        </span>
      ))}
      {views.length > 1 && (
        <span>
          <span className="text-faint">Household net: </span>
          <span className="font-semibold">
            {formatCurrency(sumBy(views, netOf))}
          </span>
        </span>
      )}
      {isSoFar && <span className="text-faint">{VIEW_NOTES.alreadyPaid}</span>}
    </div>
  );
}
