/** The Simulation bar's stat tiles and run controls. */
import { HelpTip } from "@/components/ui/help-tip";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { strategySpending } from "@/lib/pure/retirement/strategy-spending";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import type { ProjectionState } from "../projection-table-types";
import { inflationRangeText } from "@/lib/config/display-labels/retirement-projection";
import {
  BLENDED_RETURN_TILE,
  LIFETIME_RETURN_TILE,
} from "@/lib/config/display-labels/simulation";
import type { PlanYear } from "@/lib/utils/plan-year";
import { inflationTileTip } from "@/lib/config/display-labels/simulation-results";
import { SIMULATION_RUN_LABELS } from "@/lib/config/display-labels/simulation-runs";
import {
  ANCHOR_RATE_LABEL,
  ANCHOR_RATE_TIP,
  FIRST_YEAR_RATE_LABEL,
  FIRST_YEAR_RATE_TIP,
  FIRST_YEAR_SPENDING_LABEL,
} from "@/lib/config/display-labels/withdrawal";
import { simulationSpendingRaise, simulationSpread } from "./simulation-raise";
import {
  formatCurrency,
  formatPercent,
  formatRelativeTime,
} from "@/lib/utils/format";

export type SimulationRateTilesProps = {
  si: NonNullable<
    Extract<
      NonNullable<ProjectionState["mcQuery"]["data"]>,
      { simulationInputs: unknown }
    >["simulationInputs"]
  >;
  mixLines: string[];
  /** The engine's Guardrails anchor (`anchors`), else the first-year rate (yearOneRate). */
  rate: number | null;
  anchors: boolean;
  /** The plan's last year with every person's age; none before the plan's first row loads. */
  lastYear: PlanYear | undefined;
};

export function SimulationRateTiles({
  si,
  mixLines,
  rate,
  anchors,
  lastYear,
}: SimulationRateTilesProps) {
  return (
    <>
      <div className="text-center">
        <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
          {formatPercent(si.blendedMedianRate, 2)}
          <HelpTip
            maxWidth={280}
            lines={[
              ...BLENDED_RETURN_TILE.tipHead(si.blendedReturn),
              ...(mixLines.length > 0
                ? mixLines
                : ["(no asset-class weights available)"]),
              BLENDED_RETURN_TILE.tipTail,
            ]}
          />
        </div>
        <div className="text-micro text-faint">
          {BLENDED_RETURN_TILE.caption}
        </div>
        <div className="text-micro text-faint">{BLENDED_RETURN_TILE.unit}</div>
      </div>
      <div className="text-center">
        <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
          {formatPercent(si.lifetimeMedianRate, 2)}
          <HelpTip
            maxWidth={280}
            lines={LIFETIME_RETURN_TILE.tip(lastYear?.label ?? null)}
          />
        </div>
        <div className="text-micro text-faint">
          {LIFETIME_RETURN_TILE.caption(lastYear?.year ?? null)}
        </div>
        <div className="text-micro text-faint">{LIFETIME_RETURN_TILE.unit}</div>
      </div>
      <div className="text-center">
        <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
          {formatPercent(si.blendedVol, 2)}
          <HelpTip
            maxWidth={280}
            lines={[
              "Blended annual volatility (standard deviation of returns) across your current glide-path allocation:",
              ...(mixLines.length > 0
                ? mixLines
                : ["(no asset-class weights available)"]),
              "Higher volatility means a wider range of possible outcomes per trial — this is what actually creates the spread between a “bad luck” and “good luck” simulated future, same for every withdrawal strategy.",
            ]}
          />
        </div>
        <div className="text-micro text-faint">volatility</div>
        <div className="text-micro text-faint">8–19%</div>
      </div>
      {rate != null && (
        <div className="text-center">
          <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
            {formatPercent(rate, 2)}
            <HelpTip
              maxWidth={260}
              text={anchors ? ANCHOR_RATE_TIP : FIRST_YEAR_RATE_TIP}
            />
          </div>
          <div className="text-micro text-faint">
            {anchors ? ANCHOR_RATE_LABEL : FIRST_YEAR_RATE_LABEL}
          </div>
          <div className="text-micro text-faint">of your balance</div>
        </div>
      )}
    </>
  );
}

export type SimulationRunTilesProps = {
  firstDecumYear: EngineDecumulationYear | null;
  deflate: ProjectionState["deflate"];
  si: NonNullable<
    Extract<
      NonNullable<ProjectionState["mcQuery"]["data"]>,
      { simulationInputs: unknown }
    >["simulationInputs"]
  >;
  dollarMode: ProjectionState["dollarMode"];
  mcr: NonNullable<NonNullable<ProjectionState["mcQuery"]["data"]>["result"]>;
};

export function SimulationRunTiles({
  firstDecumYear,
  deflate,
  si,
  dollarMode,
  mcr,
}: SimulationRunTilesProps) {
  return (
    <>
      {firstDecumYear && (
        <div className="text-center">
          <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
            {formatCurrency(
              deflate(
                yearlyRate(
                  strategySpending(firstDecumYear),
                  firstDecumYear.proRateFraction,
                ),
                firstDecumYear.year,
              ),
            )}
            <HelpTip
              maxWidth={260}
              text={`Your ${firstDecumYear.year} retirement year's actual spending, as computed by your ACTIVE withdrawal strategy (${runningStrategyConfig(si.withdrawalStrategy).label}) and any changes you set for that year -- not a flat rate applied to today's balance. Shown in ${dollarMode === "nominal" ? "future" : "today's"} dollars, matching the Dollars toggle above the chart.`}
            />
          </div>
          <div className="text-micro text-faint">
            {FIRST_YEAR_SPENDING_LABEL}
          </div>
          {/* A unit label, not an amount. */}
          <div className="text-micro text-faint" data-privacy-visible>
            {dollarMode === "nominal" ? "future $" : "today's $"}
          </div>
        </div>
      )}
      <div className="text-center">
        <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
          {formatPercent(si.inflationRate, 2)}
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
        </div>
        <div className="text-micro text-faint">inflation</div>
        <div className="text-micro text-faint">typical 2–3%</div>
      </div>
      <div className="text-center">
        <div className="flex items-center justify-center gap-0.5 font-semibold tabular-nums">
          {mcr.numTrials.toLocaleString()}
          <HelpTip
            maxWidth={280}
            text="Number of independent simulated lifetimes run, each with its own randomized sequence of yearly returns and inflation. Your strategy's success rate is simply the share of these trials that never run out of money — more trials means a more stable estimate of that share, at the cost of slower simulation."
          />
        </div>
        <div className="text-micro text-faint">trials</div>
        <div className="text-micro text-faint">1K+</div>
      </div>
    </>
  );
}

export type SimulationRunControlsProps = {
  si: NonNullable<
    Extract<
      NonNullable<ProjectionState["mcQuery"]["data"]>,
      { simulationInputs: unknown }
    >["simulationInputs"]
  >;
  handleRerun: ProjectionState["runMonteCarlo"];
  isRerunning: ProjectionState["isRerunning"];
  handleClearCache: () => void;
  clearProjectionCacheMutation: ProjectionState["clearProjectionCacheMutation"];
  setShowAssumptions: ProjectionState["setShowAssumptions"];
  ps: { border: string; pill: string; accent: string };
};

export function SimulationRunControls({
  si,
  handleRerun,
  isRerunning,
  handleClearCache,
  clearProjectionCacheMutation,
  setShowAssumptions,
  ps,
}: SimulationRunControlsProps) {
  return (
    <>
      {/* Full-width fallback below ~1024px, where this bar runs out of room;
        otherwise the cluster squeezes between the stat blocks. */}
      <div className="ml-auto flex basis-full flex-wrap items-center justify-end gap-x-3 gap-y-1.5 lg:basis-auto">
        {si.computedAt && (
          <div className="text-center">
            <div className="text-xs font-semibold whitespace-nowrap tabular-nums">
              {formatRelativeTime(si.computedAt)}
            </div>
            <div className="text-micro text-faint">
              {SIMULATION_RUN_LABELS.short}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={handleRerun}
          disabled={isRerunning}
          className="text-label border-subtle text-muted hover:bg-surface-primary/80 rounded-md border px-3 py-1.5 font-semibold shadow-sm transition-colors disabled:opacity-50"
        >
          {isRerunning ? "Running…" : "Re-run"}
        </button>
        <button
          type="button"
          onClick={handleClearCache}
          disabled={clearProjectionCacheMutation.isPending}
          className="text-label border-subtle text-muted hover:bg-surface-primary/80 rounded-md border px-3 py-1.5 font-semibold shadow-sm transition-colors disabled:opacity-50"
        >
          {clearProjectionCacheMutation.isPending ? "Clearing…" : "Clear Cache"}
        </button>
        <button
          type="button"
          onClick={() => setShowAssumptions(true)}
          className={`text-label rounded-md border px-3 py-1.5 font-semibold shadow-sm transition-colors ${ps.border} ${ps.accent} hover:bg-surface-primary/80`}
        >
          View Assumptions &rarr;
        </button>
      </div>
    </>
  );
}
