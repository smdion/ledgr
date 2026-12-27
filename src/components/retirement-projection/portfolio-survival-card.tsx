"use client";

/** The hero's Portfolio Survival card, the ring every hero card draws, and the hero's skeleton. */
import { successPercentPoints } from "@/lib/utils/format";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { longHorizonTip } from "@/lib/config/display-labels";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { SIMULATION_TONE_CLASS } from "@/lib/config/simulation-tones";
import type { PlanFailureReason } from "@/lib/pure/retirement/plan-outcome";
import type { PlanYear } from "@/lib/utils/plan-year";
import type { ProjectionState } from "./projection-table-types";
import { FigureTile } from "@/components/ui/figure-tile";

/** A ring with its percentage inside, no coloured background. */
export function CompactRing({
  rate,
  tone,
  size = 48,
}: {
  rate: number;
  tone: keyof typeof SIMULATION_TONE_CLASS;
  size?: number;
}) {
  const pct = successPercentPoints(rate);
  const { ring, ringText: textColor } = SIMULATION_TONE_CLASS[tone];
  const r = (size - 8) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - rate);
  const textSize = size >= 56 ? "text-sm" : "text-xs";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        aria-hidden="true"
        className="-rotate-90"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth="4"
          className="stroke-surface-divider"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth="4"
          className={ring}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`${textSize} font-bold tabular-nums ${textColor}`}>
          {pct}%
        </span>
      </div>
    </div>
  );
}

/** The hero's five cards while its run loads. */
export function HeroSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="border-subtle bg-surface-primary/40 min-h-[128px] animate-pulse rounded-lg border p-3"
        >
          <div className="bg-surface-strong/20 h-2.5 w-20 rounded" />
          <div className="bg-surface-strong/20 mt-4 h-8 w-24 rounded" />
          <div className="bg-surface-strong/20 mt-2 h-2 w-16 rounded" />
        </div>
      ))}
    </div>
  );
}

/** The rate the card shows, its tone and its failing trials' year; null shows a placeholder. */
export type Survival = {
  successRate: number;
  tone: keyof typeof SIMULATION_TONE_CLASS;
  failure: (PlanYear & { reason: PlanFailureReason | null }) | null;
} | null;

export function PortfolioSurvivalCard({
  survival,
  engineSettings,
  isPersonFiltered,
  personFilterName,
  lastYear,
}: {
  survival: Survival;
  engineSettings: NonNullable<ProjectionState["engineSettings"]>;
  isPersonFiltered: boolean;
  personFilterName: ProjectionState["personFilterName"];
  lastYear: number | undefined;
}) {
  const retirementYears = engineSettings.endAge - engineSettings.retirementAge;

  const strategyMeta = runningStrategyConfig(engineSettings.withdrawalStrategy);
  const horizonTip = longHorizonTip(
    retirementYears,
    strategyMeta.label,
    retirementBudgetUse(strategyMeta.spendingRule),
    strategyMeta.paramFields.find((f) => typeof f.default === "number")?.label,
  );

  return (
    <FigureTile
      boxed
      centered
      name="Portfolio Survival"
      reading="planVerdict"
      help={[
        `Percentage of simulated futures where every retirement year is funded — money doesn't run out or fall short — funded from age ${engineSettings.retirementAge} through age ${engineSettings.endAge}. This is the industry-standard metric (Trinity Study, cFIREsim).`,
        "90%+ — Strong. Most planners consider this the target.",
        "75–89% — Moderate. Workable but with meaningful risk.",
        "Below 75% — Elevated risk. Review your assumptions.",
        ...(retirementYears > 30 ? [horizonTip] : []),
        'For strategies that cut spending, see "vs budget" under Lifetime Stability for the full picture.',
        ...(isPersonFiltered
          ? [
              `Always reflects the WHOLE household, not just ${personFilterName} — a simulated trial's survival depends on your shared withdrawal strategy and combined spending, not one person's accounts alone.`,
            ]
          : []),
      ]}
      note={
        survival && (
          <span title={survival.failure?.label}>
            {survival.failure
              ? `${survival.failure.reason === "depleted" ? "runs out" : "falls short"} ~${survival.failure.year}`
              : `through ${lastYear ?? "?"}`}
          </span>
        )
      }
    >
      {survival ? (
        <CompactRing
          rate={survival.successRate}
          tone={survival.tone}
          size={68}
        />
      ) : (
        <div className="bg-surface-strong/20 h-[68px] w-[68px] animate-pulse rounded-full" />
      )}
    </FigureTile>
  );
}
