"use client";

/**
 * PlanHealthCard: 0-N callouts from the plan-health helpers (account order, strategy, glide path)
 * and the rosy-assumption detector. A callout renders only when its inputs are present; the
 * stress test runs on the page's profiles and snapshot.
 */

import { Card } from "@/components/ui/card";
import { Disclaimer } from "@/components/ui/disclaimer";
import { trpc } from "@/lib/trpc";
import { validateContributionOrder } from "@/lib/pure/contributions/contribution-order";
import { checkGlidePath } from "@/lib/pure/simulation/glide-path";
import {
  detectRosyAssumptions,
  getStressTestScenarios,
  returnTableRange,
  shiftGrowthRates,
  type RosyAssumptionFlag,
} from "@/lib/pure/simulation/stress-test";
import type { GrowingPay } from "@/lib/pure/retirement/growing-pay";
import type { GrowthAboveShipped } from "@/lib/pure/simulation/return-rate-breakpoints";
import {
  recommendWithdrawalStrategy,
  type WithdrawalStrategyRecommendation,
} from "@/lib/pure/retirement/withdrawal-strategy-recommendation";
import {
  formatPercent,
  formatCurrency,
  maskAmountsInText,
} from "@/lib/utils/format";
import { STATUS_COLORS } from "@/lib/utils/colors";
import {
  FIRST_YEAR_RATE_LABEL,
  FIRST_YEAR_RATE_TIP,
} from "@/lib/config/display-labels/withdrawal";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";
import type { ProjectionRequest } from "@/lib/pure/household/profile-selection.schema";
import type { WithdrawalStrategyType } from "@/lib/config/withdrawal-strategies";

interface PlanHealthCardProps {
  /** The server's plan-health facts: the accumulation order, today's age and stock share (the
   *  glide-path check), the fixed growth rate's first age above the shipped rate, and each raise
   *  on pay the projection grows. */
  planHealth?: {
    accumulationOrder: readonly string[];
    currentAge: number;
    currentStockAllocationPercent: number | null;
    growthAboveShipped: GrowthAboveShipped | null;
    growingPay: readonly GrowingPay[];
  };
  /** The growth rates the projection runs, by age (the stress rows' range). */
  returnRates?: readonly { age: number; rate: number }[];
  inflationRate?: number;
  /** Retirement horizon for strategy recommendation. */
  retirementHorizonYears?: number;
  hasBudgetLink?: boolean;
  /** True when the household has a non-zero Social Security benefit configured. */
  hasSocialSecurity?: boolean;
  /** The strategy the active profile runs; a starting point naming it is left out. */
  runningStrategy?: WithdrawalStrategyType;
  /** The profiles and snapshot the page shows; the stress test runs on them. */
  projectionInput: ProjectionRequest;
}

function CalloutLine({
  severity,
  children,
}: {
  severity: "info" | "warn" | "danger";
  children: React.ReactNode;
}) {
  const colors =
    severity === "danger"
      ? STATUS_COLORS.red
      : severity === "warn"
        ? STATUS_COLORS.amber
        : STATUS_COLORS.blue;
  const cls = `${colors.bg} ${colors.text} border ${colors.border}`;
  return (
    <div className={`rounded px-3 py-2 text-sm ${cls}`} role="note">
      {children}
    </div>
  );
}

export function PlanHealthCard(props: PlanHealthCardProps) {
  const callouts: React.ReactNode[] = [];
  const health = props.planHealth;

  // Contribution order
  if (health && health.accumulationOrder.length > 0) {
    const orderWarnings = validateContributionOrder(health.accumulationOrder);
    for (const w of orderWarnings) {
      callouts.push(
        <CalloutLine
          key={`m1-${w.position}-${w.severity}`}
          severity={w.severity}
        >
          <strong>Contribution order:</strong> {w.message}
        </CalloutLine>,
      );
    }
  }

  // Glide path
  if (health && health.currentStockAllocationPercent !== null) {
    const glide = checkGlidePath(
      health.currentAge,
      health.currentStockAllocationPercent,
    );
    if (glide) {
      callouts.push(
        <CalloutLine key="m6-glide" severity={glide.severity}>
          <strong>Glide path:</strong> {glide.message}
        </CalloutLine>,
      );
    }
  }

  // Rosy assumptions (a nudge — full stress-test view is the side panel)
  const rosy: RosyAssumptionFlag[] = detectRosyAssumptions(
    health?.growthAboveShipped ?? null,
    props.inflationRate ?? null,
    health?.growingPay ?? [],
  );
  for (const f of rosy) {
    callouts.push(
      <CalloutLine key={`m2-${f.field}`} severity="warn">
        <strong>Assumptions:</strong> {f.message}
      </CalloutLine>,
    );
  }

  // A common starting point for the withdrawal strategy, unless it already runs
  const strategyRec: WithdrawalStrategyRecommendation | null =
    typeof props.retirementHorizonYears === "number"
      ? recommendWithdrawalStrategy({
          retirementHorizonYears: props.retirementHorizonYears,
          hasBudgetLink: props.hasBudgetLink ?? false,
          hasSocialSecurity: props.hasSocialSecurity ?? false,
          mostlyTaxAdvantaged: false,
        })
      : null;
  if (strategyRec && strategyRec.strategy !== props.runningStrategy) {
    callouts.push(
      <CalloutLine key="m4-strategy" severity="info">
        <strong>A common starting point:</strong> {strategyRec.label}.{" "}
        {maskAmountsInText(strategyRec.rationale)}
      </CalloutLine>,
    );
  }

  // Don't render the card at all if there's nothing to say.
  if (callouts.length === 0) return null;

  return (
    <Card title="Projection health">
      <div className="space-y-2">{callouts}</div>
      <StressTestPanel
        input={props.projectionInput}
        userReturn={props.returnRates && returnTableRange(props.returnRates)}
      />
      <Disclaimer className="mt-3" />
    </Card>
  );
}

/**
 * Stress test panel: projection.computeStressTest runs the plan's one engine input at fixed
 * returns three times: growth unmoved ("Your projection"), then each stress row's shift (Weak
 * and Strong markets). Each nest egg shows beside its growth rate.
 */
function StressTestPanel({
  input,
  userReturn,
}: {
  input: ProjectionRequest;
  /** The return table's lowest and highest growth rate. */
  userReturn?: ReturnType<typeof returnTableRange>;
}) {
  const scenarios = getStressTestScenarios();
  const {
    data: stressData,
    isLoading: stressLoading,
    isError: stressError,
  } = trpc.projection.computeStressTest.useQuery(input, {
    staleTime: 5 * 60 * 1000,
  });
  const resultByKey = new Map(
    (stressData?.scenarios ?? []).map((s) => [s.key, s]),
  );
  const notes = stressData && "notes" in stressData ? stressData.notes : [];
  const nestEggCell = (nestEggToday: number | null | undefined) =>
    stressLoading
      ? "…"
      : stressError
        ? "Error"
        : nestEggToday != null
          ? formatCurrency(nestEggToday)
          : "—";

  return (
    <div className="mt-4 border-t pt-3">
      <EngineWarnings warnings={notes} />
      <div className="mt-3 overflow-x-auto">
        <table
          className="w-full text-xs"
          aria-label="Stress test parameter comparison"
        >
          <caption className="sr-only">
            Compares your projection to its Weak markets and Strong markets
            rows.
          </caption>
          <thead>
            <tr className="text-faint border-b text-left">
              <th scope="col" className="py-2 pr-2 font-medium">
                Scenario
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Growth rate
              </th>
              <th
                scope="col"
                className="px-2 py-2 font-medium"
                title={FIRST_YEAR_RATE_TIP}
              >
                {FIRST_YEAR_RATE_LABEL}
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Nest egg (today&apos;s $)
              </th>
            </tr>
          </thead>
          <tbody>
            {userReturn && (
              <tr className="border-subtle border-b bg-blue-50">
                <td className="py-2 pr-2 font-semibold">Your projection</td>
                <td className="px-2 py-2">{growthRange(userReturn, 0)}</td>
                <td className="px-2 py-2">
                  {rateOrDash(stressData?.plan?.firstYearRate)}
                </td>
                <td className="px-2 py-2 font-medium">
                  {nestEggCell(stressData?.plan?.nestEggToday)}
                </td>
              </tr>
            )}
            {scenarios.map((s) => {
              const result = resultByKey.get(s.key);
              return (
                <tr key={s.key} className="border-subtle border-b">
                  <td className="py-2 pr-2">
                    <div className="font-medium">{s.label}</div>
                    <div className="text-faint text-caption">
                      {s.description}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    {userReturn ? growthRange(userReturn, s.growthShift) : "—"}
                  </td>
                  <td className="px-2 py-2">
                    {rateOrDash(result?.firstYearRate)}
                  </td>
                  <td className="px-2 py-2 font-medium">
                    {nestEggCell(result?.nestEggToday)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-label text-faint mt-2 italic">
          Each nest egg is at retirement, in today&apos;s dollars at your
          plan&apos;s inflation, as the Retirement page shows it. Each stress
          row moves only your growth rates, by the same points at every age.
          Inflation, pay and withdrawals stay yours. If your plan only works in
          the Strong markets row, consider lowering your growth rate.
        </p>
      </div>
    </div>
  );
}

/** A growth rate range as the table shows it: one rate, or its lowest and highest. `shift` is the
 *  stress row's move of every rate (0 for the plan's own row). */
function growthRange(
  range: NonNullable<ReturnType<typeof returnTableRange>>,
  shift: number,
) {
  const [low, high] = shiftGrowthRates(
    [{ rate: range.low }, { rate: range.high }],
    shift,
  ).map((band) => formatPercent(band.rate, 1));
  return low === high ? low : `${low}–${high}`;
}

/** A rate the stress run doesn't have shows as missing. */
function rateOrDash(rate: number | null | undefined) {
  return rate == null ? "—" : formatPercent(rate, 1);
}
