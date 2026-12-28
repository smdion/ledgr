"use client";

/**
 * PlanHealthCard: the server's Projection Health callouts (contribution order, glide path,
 * assumptions, a common starting point), then the stress test, which always shows and runs on
 * the page's profiles and snapshot.
 */

import { Card } from "@/components/ui/card";
import { Disclaimer } from "@/components/ui/disclaimer";
import { trpc } from "@/lib/trpc";
import {
  getStressTestScenarios,
  returnTableRange,
  shiftedRange,
} from "@/lib/pure/simulation/stress-test";
import type { PlanHealthCallout } from "@/lib/pure/retirement/plan-health-callouts";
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
import {
  PLAN_HEALTH_HEADINGS,
  STRESS_PLAN_ROW_LABEL,
  STRESS_TEST_NOTE,
} from "@/lib/config/display-labels/retirement-projection";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";
import type { ProjectionRequest } from "@/lib/pure/household/profile-selection.schema";

interface PlanHealthCardProps {
  /** The projection response's callouts, in the card's order. */
  callouts?: readonly PlanHealthCallout[];
  /** The growth rates the projection runs, by age (the stress rows' range). */
  returnRates?: readonly { age: number; rate: number }[];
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
  const callouts = props.callouts ?? [];
  // The stress test always shows, callouts or not.
  return (
    <Card title="Projection Health">
      {callouts.length > 0 && (
        <div className="space-y-2" data-reading="projectionHealth">
          {callouts.map((c) => (
            <CalloutLine key={c.key} severity={c.severity}>
              <strong>{PLAN_HEALTH_HEADINGS[c.kind]}:</strong>{" "}
              {maskAmountsInText(c.message)}
            </CalloutLine>
          ))}
        </div>
      )}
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
    <div className="mt-4 border-t pt-3" data-reading="stressTest">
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
                <td className="py-2 pr-2 font-semibold">
                  {STRESS_PLAN_ROW_LABEL}
                </td>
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
          {STRESS_TEST_NOTE.says} {STRESS_TEST_NOTE.hint}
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
  const shifted = shiftedRange(range, shift);
  const low = formatPercent(shifted.low, 1);
  const high = formatPercent(shifted.high, 1);
  return low === high ? low : `${low}–${high}`;
}

/** A rate the stress run doesn't have shows as missing. */
function rateOrDash(rate: number | null | undefined) {
  return rate == null ? "—" : formatPercent(rate, 1);
}
