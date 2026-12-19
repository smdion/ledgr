"use client";

import { Card, Metric, ProgressBar } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import {
  FI_TARGET_LABELS,
  FI_TARGET_RULE,
  wealthScoreTier,
} from "@/lib/config/display-labels";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";

export function MetricsRow({
  wealthScore,
  aawScore,
  fiProgress,
  fiTarget,
  netWorthMarket,
  netWorthCostBasis,
}: {
  wealthScore: number;
  aawScore: number;
  fiProgress: number | null;
  fiTarget: number | null;
  netWorthMarket: number;
  netWorthCostBasis: number;
}) {
  const tier = wealthScoreTier(aawScore);

  return (
    <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card
        title={
          <>
            Wealth Metrics{" "}
            <HelpTip text="Wealth Score = net worth as % of lifetime earnings. AAW Score = net worth ÷ the Money Guy wealth formula (age × gross income ÷ (10 + years until 40)): 2.0+ = PAW, 0.5 or less = UAW, average in between." />
          </>
        }
      >
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-muted text-sm">Wealth Score</span>
            <span className="text-2xl font-bold">
              {formatPercent(wealthScore)}
            </span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-muted text-sm">AAW Score</span>
            <span className="text-2xl font-bold">{aawScore.toFixed(1)}x</span>
          </div>
        </div>
        <div className="mt-2">
          <ProgressBar
            value={Math.min(aawScore, 4) / 4}
            label={tier.label}
            variant={
              tier.tier === "uaw"
                ? "danger"
                : tier.tier === "paw" || aawScore >= 1
                  ? "success"
                  : "warning"
            }
          />
        </div>
      </Card>

      <Card
        title={
          <>
            FI Progress{" "}
            <HelpTip
              text={`How close you are to financial independence. ${FI_TARGET_RULE} Both are the active Retirement Profile's, set on ${RETIREMENT_PROFILE_PLACE}.`}
            />
          </>
        }
      >
        {fiProgress === null || fiTarget === null ? (
          <Metric value="—" label={FI_TARGET_LABELS.covered} />
        ) : (
          <>
            <Metric
              value={formatPercent(fiProgress)}
              label={`Target: ${formatCurrency(fiTarget)}`}
            />
            <div className="mt-2">
              <ProgressBar
                value={fiProgress}
                variant={fiProgress >= 1 ? "success" : "info"}
                ariaLabel="Financial independence progress"
              />
            </div>
          </>
        )}
      </Card>

      <Card
        title={
          <>
            Both Views{" "}
            <HelpTip text="Market value uses current prices; cost basis uses what you originally paid. The difference is unrealized gains." />
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <div className="flex justify-between py-1">
            <span className="text-muted">Market Value</span>
            <span className="font-medium">
              {formatCurrency(netWorthMarket)}
            </span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted">Cost Basis</span>
            <span className="font-medium">
              {formatCurrency(netWorthCostBasis)}
            </span>
          </div>
          <div className="text-faint flex justify-between py-1 text-xs">
            <span>Difference</span>
            <span>{formatCurrency(netWorthMarket - netWorthCostBasis)}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
