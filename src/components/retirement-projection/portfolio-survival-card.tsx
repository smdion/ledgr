"use client";

/** The hero's Portfolio Survival card and the ring every hero card draws. */
import { successPercentPoints } from "@/lib/utils/format";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { SIMULATION_TONE_CLASS } from "@/lib/config/simulation-tones";
import type { PlanFailureReason } from "@/lib/pure/retirement/plan-outcome";
import type { PlanYear } from "@/lib/utils/plan-year";
import type { ProjectionState } from "./projection-table-types";
import { KpiCard } from "./kpi-card";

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

  // Long-horizon tip names the strategy's real knob: the withdrawal rate
  // for budget-continuation strategies, none for RMD-Based (IRS formula),
  // Strategy Params for Constant %/Endowment/Vanguard Dynamic.
  const strategyMeta = runningStrategyConfig(engineSettings.withdrawalStrategy);
  const longHorizonTip =
    strategyMeta.spendingRule.yearOne === "formula"
      ? `Your projection spans ${retirementYears} years — longer than the classic 30-year 4% rule. ${strategyMeta.label} has no user-set rate to lower; consider a lower ${strategyMeta.paramFields.find((f) => typeof f.default === "number")?.label ?? "Strategy Params setting"} in Strategy Params if you want to slow spending.`
      : strategyMeta.spendingRule.yearOne !== "own_percent"
        ? `Your projection spans ${retirementYears} years — longer than the classic 30-year 4% rule. Early retirees often need a lower withdrawal rate — for ${strategyMeta.label}, that means a smaller Retirement budget, not this Initial Withdrawal Rate field.`
        : `Your projection spans ${retirementYears} years — longer than the classic 30-year 4% rule. For ${strategyMeta.label}, the knob to lower is ${strategyMeta.paramFields.find((f) => typeof f.default === "number")?.label ?? "your Strategy Params rate"}, not this Initial Withdrawal Rate field.`;

  return (
    <KpiCard
      label="Portfolio Survival"
      reading="planVerdict"
      tooltip={[
        `Percentage of simulated futures where every retirement year is funded — money doesn't run out or fall short — funded from age ${engineSettings.retirementAge} through age ${engineSettings.endAge}. This is the industry-standard metric (Trinity Study, cFIREsim).`,
        "90%+ — Strong. Most planners consider this the target.",
        "75–89% — Moderate. Workable but with meaningful risk.",
        "Below 75% — Elevated risk. Review your assumptions.",
        ...(retirementYears > 30 ? [longHorizonTip] : []),
        "For dynamic strategies that reduce spending, see Yearly Income Stability for the full picture.",
        ...(isPersonFiltered
          ? [
              `Always reflects the WHOLE household, not just ${personFilterName} — a simulated trial's survival depends on your shared withdrawal strategy and combined spending, not one person's accounts alone.`,
            ]
          : []),
      ]}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-1">
        {survival ? (
          <>
            <CompactRing
              rate={survival.successRate}
              tone={survival.tone}
              size={68}
            />
            <div
              className="text-micro text-faint"
              title={survival.failure?.label}
            >
              {survival.failure
                ? `${survival.failure.reason === "depleted" ? "runs out" : "falls short"} ~${survival.failure.year}`
                : `through ${lastYear ?? "?"}`}
            </div>
          </>
        ) : (
          <div className="bg-surface-strong/20 h-[68px] w-[68px] animate-pulse rounded-full" />
        )}
      </div>
    </KpiCard>
  );
}
