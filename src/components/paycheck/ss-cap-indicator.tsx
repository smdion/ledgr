"use client";

import { Callout } from "@/components/ui/callout";
import { formatCurrency } from "@/lib/utils/format";
import type { PaycheckResult } from "./types";

export function SSCapIndicator({ paycheck }: { paycheck: PaycheckResult }) {
  // Paydays before the job started or after it ends are empty, not the cap.
  const capPeriod = paycheck.yearSchedule.findIndex(
    (p) => !p.beforeStart && !p.afterEnd && p.ficaSS === 0,
  );
  if (capPeriod === -1) return null;
  const firstCheck = paycheck.yearSchedule.find((p) => !p.beforeStart);

  return (
    <Callout tone="info">
      <p>
        SS wage base cap hit at period {capPeriod + 1} of{" "}
        {paycheck.periodsPerYear}
        {paycheck.bonusPeriod != null &&
          paycheck.bonusPeriod <= capPeriod + 1 && (
            <span className="text-secondary ml-1">
              (bonus in period {paycheck.bonusPeriod} accelerates this)
            </span>
          )}
      </p>
      <p className="mt-1">
        Take-home increases by {formatCurrency(firstCheck?.ficaSS ?? 0)}/period
        after
      </p>
    </Callout>
  );
}
