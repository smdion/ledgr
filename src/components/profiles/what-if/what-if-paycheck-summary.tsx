"use client";

/**
 * Net take-home callout for the What-If Paycheck step, per person and household, in the header's
 * view: the regular pay on Paycheck's year panel. The caller passes the real pay for Year to date.
 */

import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { formatCurrency } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import type { PaycheckPersonView } from "@/lib/hooks/use-paycheck-person-views";

export function WhatIfPaycheckSummary({
  views,
  viewMode,
}: {
  views: Pick<PaycheckPersonView, "person" | "years">[];
  viewMode: ViewMode;
}) {
  if (views.length === 0) return null;

  const netOf = (d: (typeof views)[number]) => d.years[viewMode].net;
  const unit = viewMode === "ytd" ? "" : "/yr";

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
      {views.map((d) => (
        <span key={d.person.id}>
          <span className="text-faint">{d.person.name} net: </span>
          <span className="font-semibold">
            {formatCurrency(netOf(d))}
            {unit}
          </span>
        </span>
      ))}
      {views.length > 1 && (
        <span>
          <span className="text-faint">Household net: </span>
          <span className="font-semibold">
            {formatCurrency(sumBy(views, netOf))}
            {unit}
          </span>
        </span>
      )}
    </div>
  );
}
