"use client";

import { Card, Metric, ProgressBar } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { NET_WORTH_METRICS_TIPS } from "@/lib/config/display-labels/net-worth";
import {
  formatCurrency,
  formatPercent,
  formatWealthScore,
} from "@/lib/utils/format";
import {
  FI_TARGET_LABELS,
  FI_TARGET_RULE,
  VS_INCOME_EARNED_LABEL,
  WEALTH_SCORE_LABEL,
  incomeOnRecordNote,
  scoreNeedsIncomeNote,
  wealthScoreTier,
} from "@/lib/config/display-labels";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";

function WealthScoreBar({ score }: { score: number }) {
  const { tier, label } = wealthScoreTier(score);
  return (
    <div className="mt-2">
      <ProgressBar
        value={Math.min(score, 4) / 4}
        label={label}
        variant={tier === "below" ? "warning" : "success"}
      />
    </div>
  );
}

/** One score with its own tip: its value, or a dash and the years whose income it needs. */
function ScoreLine({
  label,
  tip,
  value,
  incomeNeeded = [],
}: {
  label: string;
  tip: string;
  value: string | null;
  incomeNeeded: number[] | undefined;
}) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-muted text-sm">
          {label} <HelpTip text={tip} />
        </span>
        <span className="text-2xl font-bold">{value ?? "—"}</span>
      </div>
      {incomeNeeded.length > 0 && (
        <p className="text-muted text-xs">
          {scoreNeedsIncomeNote(label, incomeNeeded)}
        </p>
      )}
    </>
  );
}

export function MetricsRow({
  wealthScore,
  scoreIncomeNeeded,
  vsIncomeEarned,
  fiProgress,
  fiTarget,
  netWorthMarket,
  netWorthCostBasis,
}: {
  wealthScore: number | null;
  /** The years whose unknown income leaves the score null. */
  scoreIncomeNeeded: number[] | undefined;
  /** Net worth ÷ the income on record, the years behind it, and those it still needs. */
  vsIncomeEarned: { share: number | null; years: number; needed: number[] };
  fiProgress: number | null;
  fiTarget: number | null;
  netWorthMarket: number;
  netWorthCostBasis: number;
}) {
  return (
    <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card title="Wealth Metrics">
        <ScoreLine
          label={WEALTH_SCORE_LABEL}
          tip={NET_WORTH_METRICS_TIPS.wealthScore}
          value={wealthScore === null ? null : formatWealthScore(wealthScore)}
          incomeNeeded={scoreIncomeNeeded}
        />
        {wealthScore !== null && <WealthScoreBar score={wealthScore} />}
        <div className="mt-3">
          <ScoreLine
            label={VS_INCOME_EARNED_LABEL}
            tip={NET_WORTH_METRICS_TIPS.vsIncomeEarned}
            value={
              vsIncomeEarned.share === null
                ? null
                : formatPercent(vsIncomeEarned.share)
            }
            incomeNeeded={vsIncomeEarned.needed}
          />
          {vsIncomeEarned.share !== null && (
            <p className="text-muted text-xs">
              {incomeOnRecordNote(vsIncomeEarned.years)}
            </p>
          )}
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
            Both Views <HelpTip text={NET_WORTH_METRICS_TIPS.marketVsCost} />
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
