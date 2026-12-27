"use client";

/** Coast FIRE hero KPI card: words the shared reading, which a finished run refreshes. */
import type { ReactNode } from "react";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import {
  COAST_FIRE_NOT_REACHABLE,
  coastFireBaselineOnly,
} from "@/lib/config/display-labels/retirement-projection";
import {
  COAST_FIRE_RUN_LABELS,
  COAST_FIRE_UNREACHABLE_WHY,
} from "@/lib/config/display-labels/coast-fire-run";
import { useSimulationRunSettings } from "@/lib/hooks/use-simulation-run-settings";
import { FigureTile, type FigureTone } from "@/components/ui/figure-tile";
import { CoastFireRunLine } from "./coast-fire-run-line";
import { SimulatedDetail } from "./coast-fire-detail";
import { SIMULATION_NOT_CONFIGURED_MESSAGE } from "@/lib/pure/simulation/not-configured";

type CoastFireReading = RouterOutputs["projection"]["readings"]["getCoastFire"];

interface CoastFireCardProps {
  input: Parameters<typeof trpc.projection.readings.getCoastFire.useQuery>[0];
  coastFireSimulationLoading?: boolean;
  /** Starts the run the Coast FIRE scenarios share; absent where no simulated answer shows. */
  onRunSimulation?: () => void;
}

export function CoastFireCard({
  input,
  coastFireSimulationLoading = false,
  onRunSimulation,
}: CoastFireCardProps) {
  const { data: reading } = trpc.projection.readings.getCoastFire.useQuery(
    input,
    { placeholderData: (prev) => prev, staleTime: 60_000 },
  );
  const simulated = reading?.simulated;
  const ran = simulated && !("absent" in simulated) ? simulated : null;
  const stopTodayGap = reading?.stopTodayGap;
  const { numTrials } = useSimulationRunSettings();
  const shown = reading ? headline(reading) : NO_ANSWER;

  return (
    <FigureTile
      boxed
      name="Coast FIRE"
      reading="coastFire"
      help={[
        "The earliest age at which you can stop contributing and still fund every retirement year of the projection.",
        "One year for the whole household: everyone stops contributing that year. Per-person stop years aren't modelled yet.",
        "Success criterion: every retirement year is funded from retirement money (it doesn't run out or fall short) AND the first year's spending covers your Retirement budget.",
        ...COAST_FIRE_RUN_LABELS.answersHelp(numTrials),
        ...(stopTodayGap
          ? [
              `Why stopping today fails: in ${formatPercent(stopTodayGap.rate, 0)} of simulated outcomes, stopping saving today leaves you about ${formatCurrency(stopTodayGap.shortfallToday)} (today's $) short before 59½. You'd have the money, but couldn't reach it without a penalty. Building that much more in brokerage or Roth basis by then would close it.`,
            ]
          : []),
      ]}
      tone={shown.tone}
      note={shown.note}
      footer={
        <>
          {coastFireSimulationLoading && !ran && (
            <div className="text-caption text-muted animate-pulse">
              Running simulations...
            </div>
          )}
          {simulated &&
          "absent" in simulated &&
          simulated.absent === "notConfigured" ? (
            <div className="text-caption text-muted leading-tight">
              Simulated: {SIMULATION_NOT_CONFIGURED_MESSAGE[simulated.why]}
            </div>
          ) : (
            !ran &&
            !coastFireSimulationLoading &&
            onRunSimulation && <CoastFireRunLine onRun={onRunSimulation} />
          )}
          {ran && reading && (
            <SimulatedDetail simulated={ran} answer={reading.simulatedAnswer} />
          )}
        </>
      }
    >
      {shown.value}
    </FigureTile>
  );
}

type Headline = { value: ReactNode; tone: FigureTone; note?: ReactNode };
const NO_ANSWER: Headline = { value: "—", tone: "faint" };

/** The headline worded: one big value, then the first-year lines or a short reason. Before the
 *  run, the fixed-return plan's answer is marked as its own, in a neutral color. */
function headline(reading: CoastFireReading): Headline {
  const { verdict, when } = reading;
  const whenLabel = when && when !== "today" ? when.label : "—";
  switch (verdict.kind) {
    case "none":
      return NO_ANSWER;
    case "notReachable":
      return {
        value: COAST_FIRE_NOT_REACHABLE,
        tone: "red",
        note: verdict.why && COAST_FIRE_UNREACHABLE_WHY[verdict.why],
      };
    case "baseline":
      return {
        value: coastFireBaselineOnly(when, verdict.answer),
        tone: "secondary",
        note: <FirstYearLines sustainable={verdict.sustainable} />,
      };
    case "already":
    case "retiredPlanHolds":
    case "age":
      return {
        value:
          verdict.kind === "age"
            ? whenLabel
            : COAST_FIRE_RUN_LABELS.passing[verdict.kind],
        tone: verdict.kind === "age" ? "primary" : "green",
        note: <FirstYearLines sustainable={verdict.sustainable} />,
      };
    case "stopTodayFails":
      return {
        value: whenLabel,
        tone: "amber",
        note:
          verdict.shortfallToday === null
            ? COAST_FIRE_RUN_LABELS.stopTodayOnVariance
            : `Stopping today: ~${formatCurrency(verdict.shortfallToday)} short before 59½ (locked, not broke)`,
      };
  }
}

/** The plan's first-year withdrawal against its spending, under a headline. */
function FirstYearLines({
  sustainable,
}: {
  sustainable: { withdrawalToday: number; expensesToday: number } | null;
}) {
  if (!sustainable) return null;
  return (
    <>
      <div>
        {COAST_FIRE_RUN_LABELS.firstYear.draw(sustainable.withdrawalToday)}
      </div>
      <div>
        {COAST_FIRE_RUN_LABELS.firstYear.spending(sustainable.expensesToday)}
      </div>
    </>
  );
}
