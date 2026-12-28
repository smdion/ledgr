"use client";

/** Portfolio Quick Look: the highest total from the snapshots, and the gains the Performance
 *  page shows. A change in the total isn't a gain, as it counts money put in or taken out. */

import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { FigureTile } from "@/components/ui/figure-tile";
import { HelpTip } from "@/components/ui/help-tip";
import { ReturnFigure } from "@/components/performance/return-figure";
import { GainsBehindLine } from "@/components/performance/row-difference";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { PERFORMANCE_TIPS } from "@/lib/config/display-labels/performance-tips";
import { PORTFOLIO_TIPS } from "@/lib/config/display-labels/portfolio-tips";
import { portfolioPeak } from "@/lib/pure/net-worth/portfolio-peak";
import { trpc } from "@/lib/trpc";
import { gainLossTextColor } from "@/lib/utils/colors";
import {
  formatCurrency,
  formatDate,
  formatPercent,
  TILE_MONEY_DECIMALS,
} from "@/lib/utils/format";

const money = (v: number) => formatCurrency(v, TILE_MONEY_DECIMALS);

/** A gain Performance shows, in its gain or loss colour; none when it has none. */
function Gain({
  name,
  tip,
  amount,
  note,
}: {
  name: string;
  tip?: string;
  amount: number | undefined;
  note?: ReactNode;
}) {
  return (
    <FigureTile name={name} tip={tip && <HelpTip text={tip} />} note={note}>
      {amount === undefined ? (
        <span className="text-muted text-sm font-normal">Not enough data</span>
      ) : (
        <span className={gainLossTextColor(amount, "good")}>
          {money(amount)}
        </span>
      )}
    </FigureTile>
  );
}

export function PortfolioQuickLook({
  snapshots,
}: {
  snapshots: { id: number; date: string; total: number }[];
}) {
  const { data: performance } = trpc.performance.computeSummary.useQuery();
  const high = portfolioPeak(snapshots);
  if (!high || !performance) return null;

  // A year nobody typed into has balances alone, so no gain yet.
  const thisYear = performance.annualRows.find(
    (r) =>
      r.isCurrentYear && r.category === PERF_CATEGORY_ALL && !r.nothingTyped,
  );

  return (
    <Card title="Portfolio Quick Look" className="mb-4">
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-4">
        <FigureTile
          name="All-Time High"
          note={formatDate(high.peak.date, "medium")}
          money={high.peak.total}
        />
        <FigureTile
          name="vs. Peak"
          tip={<HelpTip text={PORTFOLIO_TIPS.vsPeak} />}
          note={high.below > 0 && `-${formatPercent(high.belowShare, 1)}`}
        >
          {high.below > 0 ? `-${money(high.below)}` : "At all-time high"}
        </FigureTile>
        <Gain
          name={thisYear ? `${thisYear.year} Gain` : "This Year's Gain"}
          tip={PORTFOLIO_TIPS.yearGain}
          amount={thisYear?.yearlyGainLoss}
          note={
            thisYear && (
              <>
                <ReturnFigure row={thisYear} linked={false} /> return
                <GainsBehindLine
                  accounts={performance.accountRows.filter(
                    (a) => a.year === thisYear.year,
                  )}
                />
              </>
            )
          }
        />
        <Gain
          name="Lifetime Gains"
          tip={PERFORMANCE_TIPS.lifetimeGains}
          amount={performance.lifetimeTotals?.gains ?? undefined}
        />
      </div>
    </Card>
  );
}
