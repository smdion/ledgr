"use client";

import { COST_KINDS } from "@/lib/config/performance-help";
import React from "react";
import { Card, Metric } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/utils/format";
import { HelpTip } from "@/components/ui/help-tip";
import { PERFORMANCE_TIPS } from "@/lib/config/display-labels/performance-tips";
import type { LifetimeTotals } from "./types";

type LifetimeSummaryCardsProps = {
  totals: LifetimeTotals;
  snapshotDate?: string | null;
};

export function LifetimeSummaryCards({
  totals,
  snapshotDate,
}: LifetimeSummaryCardsProps) {
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-5">
      <Card
        title={
          <>
            Portfolio Value
            <HelpTip text={PERFORMANCE_TIPS.portfolioValue} />
          </>
        }
      >
        <Metric
          value={formatCurrency(totals.endingBalance)}
          label={
            snapshotDate
              ? `As of ${formatDate(snapshotDate, "monthDay")} snapshot`
              : undefined
          }
        />
      </Card>
      <Card
        title={
          <>
            Lifetime Gains
            <HelpTip text={PERFORMANCE_TIPS.lifetimeGains} />
          </>
        }
      >
        <Metric
          value={formatCurrency(totals.gains)}
          trend={{
            value: totals.gains >= 0 ? "Investment gains" : "Investment losses",
            isPositive: totals.gains >= 0,
          }}
        />
      </Card>
      <Card title="Lifetime Contributions" reading="performance">
        <Metric
          value={formatCurrency(totals.contributions)}
          label="Employee + employer combined"
        />
      </Card>
      <Card title="Lifetime Match">
        <Metric value={formatCurrency(totals.match)} label="Employer match" />
      </Card>
      <Card
        title={
          <>
            Lifetime {COST_KINDS.accountFees.label}
            <HelpTip
              text={`${COST_KINDS.accountFees.help} ${COST_KINDS.fundCosts.label} (expense ratios) aren't included — they're inside the funds' prices; see Benchmarks.`}
            />
          </>
        }
      >
        <Metric
          value={formatCurrency(totals.fees)}
          label="Charged to your accounts"
        />
      </Card>
    </div>
  );
}
