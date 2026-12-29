/** The Simulation bar's figures, its trial count and its run controls. */
import { HelpTip } from "@/components/ui/help-tip";
import { FigureTile } from "@/components/ui/figure-tile";
import { Button } from "@/components/ui/button";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { strategySpending } from "@/lib/pure/retirement/strategy-spending";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import type { ProjectionState } from "../projection-table-types";
import { inflationRangeText } from "@/lib/config/display-labels/retirement-projection";
import {
  BLENDED_RETURN_TILE,
  LIFETIME_RETURN_TILE,
  SIMULATION_BAR_LABELS,
} from "@/lib/config/display-labels/simulation";
import type { PlanYear } from "@/lib/utils/plan-year";
import { inflationTileTip } from "@/lib/config/display-labels/simulation-results";
import { SIMULATION_RUN_LABELS } from "@/lib/config/display-labels/simulation-runs";
import {
  ANCHOR_RATE_LABEL,
  ANCHOR_RATE_TIP,
  anchorRateBand,
  FIRST_YEAR_RATE_LABEL,
  FIRST_YEAR_RATE_TIP,
  FIRST_YEAR_SPENDING_LABEL,
} from "@/lib/config/display-labels/withdrawal";
import { simulationSpendingRaise, simulationSpread } from "./simulation-raise";
import { gkRailsOf } from "@/lib/pure/simulation/anchor-range";
import { formatPercent, formatRelativeTime } from "@/lib/utils/format";

type SimulationInputs = NonNullable<
  Extract<
    NonNullable<ProjectionState["mcQuery"]["data"]>,
    { simulationInputs: unknown }
  >["simulationInputs"]
>;

export type SimulationRateTilesProps = {
  si: SimulationInputs;
  mixLines: string[];
  /** The plan's last year with every person's age; none before the plan's first row loads. */
  lastYear: PlanYear | undefined;
};

/** The growth and swing figures: what the mix does in a typical run. */
export function SimulationRateTiles({
  si,
  mixLines,
  lastYear,
}: SimulationRateTilesProps) {
  const mix =
    mixLines.length > 0 ? mixLines : ["(no asset-class weights available)"];
  return (
    <>
      <FigureTile
        name={BLENDED_RETURN_TILE.name}
        note={BLENDED_RETURN_TILE.note}
        tip={
          <HelpTip
            maxWidth={280}
            lines={[
              ...BLENDED_RETURN_TILE.tipHead(si.blendedReturn),
              ...mix,
              BLENDED_RETURN_TILE.tipTail,
            ]}
          />
        }
      >
        {formatPercent(si.blendedMedianRate, 2)}
      </FigureTile>
      <FigureTile
        name={LIFETIME_RETURN_TILE.name(lastYear?.year ?? null)}
        note={LIFETIME_RETURN_TILE.note}
        tip={
          <HelpTip
            maxWidth={280}
            lines={LIFETIME_RETURN_TILE.tip(lastYear?.label ?? null)}
          />
        }
      >
        {formatPercent(si.lifetimeMedianRate, 2)}
      </FigureTile>
      <FigureTile
        name={SIMULATION_BAR_LABELS.swings.name}
        note={SIMULATION_BAR_LABELS.swings.note}
        tip={
          <HelpTip
            maxWidth={280}
            lines={[
              SIMULATION_BAR_LABELS.swings.tipHead,
              ...mix,
              SIMULATION_BAR_LABELS.swings.tipTail,
            ]}
          />
        }
      >
        {formatPercent(si.blendedVol, 2)}
      </FigureTile>
    </>
  );
}

export type SimulationRunTilesProps = {
  firstDecumYear: EngineDecumulationYear | null;
  deflate: ProjectionState["deflate"];
  si: SimulationInputs;
  dollarMode: ProjectionState["dollarMode"];
  /** The engine's Guardrails anchor (`anchors`), else the first-year rate (yearOneRate). */
  rate: number | null;
  anchors: boolean;
};

/** The inflation, first-year spending and withdrawal-rate figures. */
export function SimulationRunTiles({
  firstDecumYear,
  deflate,
  si,
  dollarMode,
  rate,
  anchors,
}: SimulationRunTilesProps) {
  return (
    <>
      <FigureTile
        name={SIMULATION_BAR_LABELS.inflation.name}
        note={SIMULATION_BAR_LABELS.inflation.note}
        tip={
          <HelpTip
            maxWidth={280}
            lines={[
              inflationTileTip(
                si.inflationRisk.stdDev,
                simulationSpendingRaise(si),
              ),
              ...(simulationSpread(si) === undefined
                ? []
                : [
                    inflationRangeText(
                      si.inflationRate,
                      si.inflationRisk.stdDev,
                    ),
                  ]),
            ]}
          />
        }
      >
        {formatPercent(si.inflationRate, 2)}
      </FigureTile>
      {firstDecumYear && (
        <FigureTile
          name={FIRST_YEAR_SPENDING_LABEL}
          // A unit label, not an amount.
          note={
            <span data-privacy-visible>
              {dollarMode === "nominal" ? "future $" : "today's $"}
            </span>
          }
          tip={
            <HelpTip
              maxWidth={260}
              text={`What you spend in ${firstDecumYear.year}, your first retirement year, shown as a full year's amount. Your withdrawal strategy (${runningStrategyConfig(si.withdrawalStrategy).label}) and any changes you set for that year decide it. It isn't a flat rate on today's balance. Shown in ${dollarMode === "nominal" ? "future" : "today's"} dollars, matching the Dollars toggle above the chart.`}
            />
          }
          money={deflate(
            yearlyRate(
              strategySpending(firstDecumYear),
              firstDecumYear.proRateFraction,
            ),
            firstDecumYear.year,
          )}
        />
      )}
      {rate != null && (
        <RateFigure rate={rate} anchors={anchors} band={si.guardrails} />
      )}
    </>
  );
}

/** The withdrawal-rate figure: under Guardrails the anchor and the band it defends. */
function RateFigure({
  rate,
  anchors,
  band,
}: {
  rate: number;
  anchors: boolean;
  band: SimulationInputs["guardrails"];
}) {
  const worded = anchors && band ? anchorRateBand(gkRailsOf(rate, band)) : null;
  return (
    <FigureTile
      name={anchors ? ANCHOR_RATE_LABEL : FIRST_YEAR_RATE_LABEL}
      note={worded?.note ?? SIMULATION_BAR_LABELS.balanceNote}
      tip={
        <HelpTip
          maxWidth={260}
          text={
            worded?.tip ?? (anchors ? ANCHOR_RATE_TIP : FIRST_YEAR_RATE_TIP)
          }
        />
      }
    >
      {formatPercent(rate, 2)}
    </FigureTile>
  );
}

/** The dot between the bar's top-line facts. */
export const Dot = () => (
  <span aria-hidden className="text-faint">
    ·
  </span>
);

/** The run's trial count and when it last ran, for the bar's top line. */
export function SimulationRunCount({
  numTrials,
  computedAt,
}: {
  numTrials: number;
  computedAt: SimulationInputs["computedAt"];
}) {
  return (
    <>
      <span className="inline-flex items-center gap-0.5">
        {SIMULATION_BAR_LABELS.trials(numTrials)}
        <HelpTip maxWidth={280} text={SIMULATION_BAR_LABELS.trialsTip} />
      </span>
      {computedAt && (
        <>
          <Dot />
          <span className="whitespace-nowrap">
            {SIMULATION_RUN_LABELS.short} {formatRelativeTime(computedAt)}
          </span>
        </>
      )}
    </>
  );
}

export type SimulationRunControlsProps = {
  /** Unset while the Simulation runs by itself: a run of the same plan gives the same figures. */
  handleRerun?: ProjectionState["runMonteCarlo"];
  isRerunning: ProjectionState["isRerunning"];
  handleClearCache: () => void;
  clearProjectionCacheMutation: ProjectionState["clearProjectionCacheMutation"];
  setShowAssumptions: ProjectionState["setShowAssumptions"];
};

export function SimulationRunControls({
  handleRerun,
  isRerunning,
  handleClearCache,
  clearProjectionCacheMutation,
  setShowAssumptions,
}: SimulationRunControlsProps) {
  // Clearing the cache is admin-only.
  const canClearCache = isAdmin(useUser());
  return (
    <div className="flex flex-wrap items-center gap-2">
      {handleRerun && (
        <Button
          variant="secondary"
          size="sm"
          onClick={handleRerun}
          disabled={isRerunning}
        >
          {isRerunning ? "Running…" : "Re-run"}
        </Button>
      )}
      {canClearCache && (
        <Button
          variant="secondary"
          size="sm"
          onClick={handleClearCache}
          disabled={clearProjectionCacheMutation.isPending}
        >
          {clearProjectionCacheMutation.isPending ? "Clearing…" : "Clear Cache"}
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setShowAssumptions(true)}
      >
        View Assumptions &rarr;
      </Button>
    </div>
  );
}
