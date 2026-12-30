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
  const { gains } = totals;
  const isGain = gains !== null && gains >= 0;
  /** A tile's amount, or a dash while nobody has typed into any year. */
  const amount = (total: number | null) =>
    total === null ? { children: "—" } : { money: total };
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-5">
      <div className={FIGURE_TILE_BOX}>
        <FigureTile
          name="Investment Value"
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
          note={
            isGain || gains === null ? "Investment gains" : "Investment losses"
          }
        >
          {gains === null ? (
            "—"
          ) : (
            <span className={gainLossTextColor(gains, "good")}>
              <span aria-hidden="true">{isGain ? "▲ " : "▼ "}</span>
              {formatCurrency(gains, TILE_MONEY_DECIMALS)}
            </span>
          )}
        </FigureTile>
      </div>
      <div className={FIGURE_TILE_BOX} data-reading="performance">
        <FigureTile
          name="Lifetime Contributions"
          tip={null}
          note="Employee + employer combined"
          {...amount(totals.contributions)}
        />
      </div>
      <div className={FIGURE_TILE_BOX}>
        <FigureTile
          name="Lifetime Match"
          tip={null}
          note="Employer match"
          {...amount(totals.match)}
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
          {...amount(totals.fees)}
        />
      </div>
    </div>
  );
}
