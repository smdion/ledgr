/** The Simulation bar: what was run, its figures and its run controls. */
import { yearOneRate } from "@/lib/pure/retirement/year-one-rate";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import {
  RETURNS_PICK_LABELS,
  SIMULATION_BAR_LABELS,
} from "@/lib/config/display-labels/simulation";
import type { PlanYear } from "@/lib/utils/plan-year";
import { HelpTip } from "@/components/ui/help-tip";
import { Badge } from "@/components/ui/badge";
import { ControlZone } from "../pill-btn";
import { formatPercent } from "@/lib/utils/format";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { firstSpendingYear } from "@/lib/pure/engine";
import type { ProjectionState } from "../projection-table-types";
import {
  SimulationRateTiles,
  SimulationRunTiles,
  SimulationRunCount,
  SimulationRunControls,
  Dot,
} from "./mc-summary-tiles";

export type SimulationBarProps = {
  si: NonNullable<
    Extract<
      NonNullable<ProjectionState["mcQuery"]["data"]>,
      { simulationInputs: unknown }
    >["simulationInputs"]
  >;
  mcr: NonNullable<NonNullable<ProjectionState["mcQuery"]["data"]>["result"]>;
  result: ProjectionState["result"];
  deflate: ProjectionState["deflate"];
  dollarMode: ProjectionState["dollarMode"];
  handleRerun: ProjectionState["runMonteCarlo"];
  isRerunning: ProjectionState["isRerunning"];
  handleClearCache: () => void;
  clearProjectionCacheMutation: ProjectionState["clearProjectionCacheMutation"];
  setShowAssumptions: ProjectionState["setShowAssumptions"];
  /** The plan's last year with every person's age; none before the plan's first row loads. */
  lastYear?: PlanYear;
};

/** Each glide path's colour on the mix's pill. */
const MIX_PILL: Record<SimulationBarProps["si"]["preset"], string> = {
  aggressive: "text-white bg-red-500",
  default: "text-white bg-blue-500",
  conservative: "text-white bg-green-600",
  moneyGuy: "text-white bg-amber-600",
  custom: "text-white bg-purple-500",
};

/** The Simulation bar: what was run on its top line, then one row of figures. */
export function SimulationBar({
  si,
  mcr,
  result,
  deflate,
  dollarMode,
  handleRerun,
  isRerunning,
  handleClearCache,
  clearProjectionCacheMutation,
  setShowAssumptions,
  lastYear,
}: SimulationBarProps) {
  // The first retirement year that spends: its `spending` (under the active strategy and
  // overrides), as a rate a year, feeds the first-year spending figure.
  const firstDecumYear: EngineDecumulationYear | null =
    (result && firstSpendingYear(result.projectionByYear)) ?? null;

  // The engine's Guardrails anchor when the strategy sets one, else the first-year rate.
  const anchor = result?.strategyAnchorRate ?? null;
  const rate = anchor ?? (result ? yearOneRate(result.projectionByYear) : null);

  // Asset mix behind the growth and swing figures: same weights (current glide-path
  // allocation) for both, so one description serves both tips.
  const mixLines = si.assetClasses
    .map((ac) => {
      const w = si.currentAllocation[ac.id] ?? 0;
      return w > 0
        ? `${formatPercent(w, 0)} ${ac.name} (${formatPercent(ac.compoundedReturn, 1)} a year above inflation, compounded, ${formatPercent(ac.stdDev, 1)} volatility)`
        : null;
    })
    .filter((l): l is string => l !== null);
  const { unusedBecause } = si.returns;
  return (
    <ControlZone tone="results" title="Simulation" why="what was run">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="text-label text-secondary flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-0.5">
            <span
              className={`rounded-md px-2 py-0.5 font-semibold shadow-sm ${MIX_PILL[si.preset]}`}
            >
              {SIMULATION_BAR_LABELS.mix(si.presetLabel, si.preset)}
            </span>
            <HelpTip
              maxWidth={280}
              text={`${si.presetDescription} Every trial in this simulation draws from these same return/volatility/inflation assumptions — the withdrawal strategy in the Profile panel (${runningStrategyConfig(si.withdrawalStrategy).label}) only decides how much gets spent each year, not what the market does.`}
            />
          </span>
          <Dot />
          <span>
            {unusedBecause === null
              ? `${RETURNS_PICK_LABELS.returns}: ${RETURNS_PICK_LABELS.sources[si.returns.source]}`
              : RETURNS_PICK_LABELS.centredOn[unusedBecause]}
          </span>
          {si.taxMode === "advanced" && (
            <>
              <Dot />
              <span className="inline-flex items-center gap-0.5">
                Tax-aware
                <HelpTip
                  maxWidth={260}
                  text="Advanced tax mode: every simulated trial tracks each account's own tax treatment (Traditional/Roth/HSA/brokerage) separately when computing withdrawals. Simple mode collapses these into one approximate balance instead, trading some precision for speed. It counts retirement money only, so Portfolio savings and the Brokerage page's annual increase are left out."
                />
              </span>
            </>
          )}
          {si.hasAssetClassOverrides && (
            <>
              <Dot />
              <Badge color="amber" size="sm" case="normal">
                Your figures
                <HelpTip
                  maxWidth={260}
                  text="One or more asset classes are using changed return/volatility figures instead of their stored ones — the return, volatility, and asset-mix figures below already reflect your numbers."
                />
              </Badge>
            </>
          )}
          <Dot />
          <SimulationRunCount
            numTrials={mcr.numTrials}
            computedAt={si.computedAt}
          />
        </div>
        <SimulationRunControls
          handleRerun={handleRerun}
          isRerunning={isRerunning}
          handleClearCache={handleClearCache}
          clearProjectionCacheMutation={clearProjectionCacheMutation}
          setShowAssumptions={setShowAssumptions}
        />
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-3 border-t border-dashed border-current/15 pt-2.5">
        <SimulationRateTiles si={si} mixLines={mixLines} lastYear={lastYear} />
        <SimulationRunTiles
          firstDecumYear={firstDecumYear}
          deflate={deflate}
          si={si}
          dollarMode={dollarMode}
          rate={rate}
          anchors={anchor !== null}
        />
      </div>
    </ControlZone>
  );
}
