"use client";

import { COST_KINDS } from "@/lib/config/performance-help";
import React from "react";
import { FIGURE_TILE_BOX, FigureTile } from "@/components/ui/figure-tile";
import {
  formatCurrency,
  formatDate,
  TILE_MONEY_DECIMALS,
} from "@/lib/utils/format";
import { gainLossTextColor } from "@/lib/utils/colors";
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
  const isGain = totals.gains >= 0;
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-5">
      <div className={FIGURE_TILE_BOX}>
        <FigureTile
          name="Portfolio Value"
          tip={<HelpTip text={PERFORMANCE_TIPS.portfolioValue} />}
          note={
            snapshotDate &&
            `As of ${formatDate(snapshotDate, "monthDay")} snapshot`
          }
          money={totals.endingBalance}
        />
      </div>
      <div className={FIGURE_TILE_BOX}>
        <FigureTile
          name="Lifetime Gains"
          tip={<HelpTip text={PERFORMANCE_TIPS.lifetimeGains} />}
          note={isGain ? "Investment gains" : "Investment losses"}
        >
          <span className={gainLossTextColor(totals.gains, "good")}>
            <span aria-hidden="true">{isGain ? "▲ " : "▼ "}</span>
            {formatCurrency(totals.gains, TILE_MONEY_DECIMALS)}
          </span>
        </FigureTile>
      </div>
      <div className={FIGURE_TILE_BOX} data-reading="performance">
        <FigureTile
          name="Lifetime Contributions"
          tip={null}
          note="Employee + employer combined"
          money={totals.contributions}
        />
      </div>
      <div className={FIGURE_TILE_BOX}>
        <FigureTile
          name="Lifetime Match"
          tip={null}
          note="Employer match"
          money={totals.match}
        />
      </div>
      <div className={FIGURE_TILE_BOX}>
        <FigureTile
          name={`Lifetime ${COST_KINDS.accountFees.label}`}
          tip={
            <HelpTip
              text={`${COST_KINDS.accountFees.help} ${COST_KINDS.fundCosts.label} (expense ratios) aren't included — they're inside the funds' prices; see Benchmarks.`}
            />
          }
          note="Charged to your accounts"
          money={totals.fees}
        />
      </div>
    </div>
  );
}
