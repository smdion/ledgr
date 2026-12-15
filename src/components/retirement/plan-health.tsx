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

interface PlanHealthCardProps {
  /** Accumulation account order. If absent, the account-order callout is hidden. */
  accumulationOrder?: readonly string[];
  /** Primary user's current age + stock %. Both required for the glide-path check. */
  currentAge?: number;
  stockAllocationPercent?: number;
  /** User-set assumptions for rosy-detection: the return table the projection runs, by age. */
  returnRates?: readonly { age: number; rate: number }[];
  inflationRate?: number;
  salaryGrowthRate?: number | null;
  /** Retirement horizon for strategy recommendation. */
  retirementHorizonYears?: number;
  hasBudgetLink?: boolean;
  /** True when the household has a non-zero Social Security benefit configured. */
  hasSocialSecurity?: boolean;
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

  // Contribution order
  if (props.accumulationOrder && props.accumulationOrder.length > 0) {
    const orderWarnings = validateContributionOrder(props.accumulationOrder);
    for (const w of orderWarnings) {
      callouts.push(
        <CalloutLine key={`m1-${w.category}`} severity={w.severity}>
          <strong>Contribution order:</strong> {w.message}
        </CalloutLine>,
      );
    }
  }

  // Glide path
  if (
    typeof props.currentAge === "number" &&
    typeof props.stockAllocationPercent === "number"
  ) {
    const glide = checkGlidePath(
      props.currentAge,
      props.stockAllocationPercent,
    );
    if (glide) {
      callouts.push(
        <CalloutLine key="m6-glide" severity={glide.severity}>
          <strong>Allocation:</strong> {glide.message}
        </CalloutLine>,
      );
    }
  }

  // Rosy assumptions (a nudge — full stress-test view is the side panel)
  if (
    props.returnRates &&
    typeof props.inflationRate === "number" &&
    typeof props.salaryGrowthRate === "number"
  ) {
    const rosy: RosyAssumptionFlag[] = detectRosyAssumptions(
      props.returnRates,
      props.inflationRate,
      props.salaryGrowthRate,
    );
    for (const f of rosy) {
      callouts.push(
        <CalloutLine key={`m2-${f.field}`} severity="warn">
          <strong>Assumptions:</strong> {f.message}
        </CalloutLine>,
      );
    }
  }

  // A common starting point for the withdrawal strategy
  let strategyRec: WithdrawalStrategyRecommendation | null = null;
  if (typeof props.retirementHorizonYears === "number") {
    strategyRec = recommendWithdrawalStrategy({
      retirementHorizonYears: props.retirementHorizonYears,
      hasBudgetLink: props.hasBudgetLink ?? false,
      hasSocialSecurity: props.hasSocialSecurity ?? false,
      mostlyTaxAdvantaged: false,
    });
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
 * Stress test panel: projection.computeStressTest reruns the deterministic engine once per
 * stress row (Weak and Strong markets); each nest egg shows beside its growth rate.
 */
function StressTestPanel({
  input,
  userReturn,
}: {
  input: ProjectionRequest;
  /** The return table's lowest and highest return. */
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
              <YourProjectionRow input={input} userReturn={userReturn} />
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
                    {stressLoading
                      ? "…"
                      : stressError
                        ? "Error"
                        : result?.nestEggToday != null
                          ? formatCurrency(result.nestEggToday)
                          : "—"}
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

/** A rate a reading or the stress run doesn't have shows as missing. */
function rateOrDash(rate: number | null | undefined) {
  return rate == null ? "—" : formatPercent(rate, 1);
}

/** The plan's own row: its growth rates as the page holds them, and its nest egg at retirement
 *  from the nest egg reading, on the stress test's input (the saved settings). A figure a reading
 *  doesn't have shows as missing. */
function YourProjectionRow({
  input,
  userReturn,
}: {
  input: ProjectionRequest;
  userReturn: NonNullable<ReturnType<typeof returnTableRange>>;
}) {
  const nestEgg = trpc.projection.readings.getNestEgg.useQuery(input).data;
  const settings =
    trpc.projection.readings.getPlanSettings.useQuery(input).data;
  const atRetirement = nestEgg?.atRetirement?.baseline ?? null;
  return (
    <tr className="border-subtle border-b bg-blue-50">
      <td className="py-2 pr-2 font-semibold">Your projection</td>
      <td className="px-2 py-2">{growthRange(userReturn, 0)}</td>
      <td className="px-2 py-2">
        {rateOrDash(settings?.fixed?.firstYearRate)}
      </td>
      <td className="px-2 py-2 font-medium">
        {atRetirement ? formatCurrency(atRetirement.today) : "—"}
      </td>
    </tr>
  );
}
