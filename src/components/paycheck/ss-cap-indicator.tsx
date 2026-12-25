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
        Social Security stops at check {capPeriod + 1} of{" "}
        {paycheck.periodsPerYear}: pay has reached the wage base.
        {paycheck.bonusPeriod != null &&
          paycheck.bonusPeriod <= capPeriod + 1 && (
            <span className="text-secondary ml-1">
              The bonus in check {paycheck.bonusPeriod} brings it sooner.
            </span>
          )}
      </p>
      <p className="mt-1">
        From that check on, take-home pay rises by{" "}
        {formatCurrency(firstCheck?.ficaSS ?? 0)} a check.
      </p>
    </Callout>
  );
}
