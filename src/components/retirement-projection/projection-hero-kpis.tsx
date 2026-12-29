"use client";

/** The hero figures: five cards in one look, the Simulation's once it has run. */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import {
  baselineNestEgg,
  peakClosing,
  simulatedOrBaseline,
} from "@/lib/pure/retirement/nest-egg-display";
import { dominantFailureReason } from "@/lib/pure/retirement/plan-outcome";
import { simulationRateTone } from "@/lib/config/simulation-bar";
import { rowTotal } from "@/lib/pure/retirement/row-total";
import { usePlanVerdict } from "./use-plan-verdict";
import { useNestEgg } from "./use-nest-egg";
import { formatCurrency } from "@/lib/utils/format";
import { LIFETIME_STABILITY_TIPS } from "@/lib/config/display-labels/simulation-results";
import type { ProjectionState } from "./projection-table-types";
import { FigureTile } from "@/components/ui/figure-tile";
import {
  CompactRing,
  HeroSkeleton,
  PortfolioSurvivalCard,
} from "./portfolio-survival-card";
import { CoastFireCard } from "@/components/retirement-projection/coast-fire-card";
import { simulationDollars } from "@/lib/pure/simulation/dollars";
import {
  FIXED_RETURN_PLAN,
  fixedReturnFigure,
  glidePathName,
} from "@/lib/config/display-labels/retirement-projection";

export function ProjectionHeroKpis({ state }: { state: ProjectionState }) {
  // The plan verdict: the main view's Investment Survival and Funding Duration word it.
  const verdict = usePlanVerdict(
    state.simulationQueryInput,
    state.mcQuery.dataUpdatedAt,
  );
  const served = useNestEgg(state);
  // A truthy `state.result` implies engineSettings (use-projection-derived.ts).
  if (!state.result) return null;

  const {
    result,
    engineSettings,
    isPersonFiltered,
    personFilterName,
    personDepletionInfo,
    getPersonYearTotals,
    deflate,
    viewSimulation,
    simulationLoading,
    debouncedBaseInput,
    coastFireSimulationQuery,
    dollarMode,
    yearOfAge,
  } = state;

  const currentAge = result.projectionByYear[0]?.age ?? 0;
  const alreadyRetired = currentAge >= engineSettings.retirementAge;
  const retYear = alreadyRetired
    ? result.projectionByYear[0]
    : result.projectionByYear.find(
        (yearRow) => yearRow.age === engineSettings.retirementAge,
      );
  const retPt = retYear ? getPersonYearTotals(retYear) : null;
  // The engine's retirement money (baselineNestEgg, as the reading); a person filter shows theirs.
  const household = baselineNestEgg(
    result.projectionByYear,
    alreadyRetired ? currentAge : engineSettings.retirementAge,
  );
  const nestEgg =
    retYear && retPt
      ? deflate(retPt.balance, retYear.year, "end")
      : household
        ? deflate(household.nominal, household.year, "end")
        : 0;
  const closing = (yearRow: (typeof result.projectionByYear)[number]) =>
    deflate(
      getPersonYearTotals(yearRow)?.balance ?? rowTotal(yearRow),
      yearRow.year,
      "end",
    );
  // The reading's Peak Balance in the main view; a person filter peaks that person's money.
  const peakBalance =
    served?.peak ?? peakClosing(result.projectionByYear, closing).balance;
  // The view's run (`viewSimulation`): Coast FIRE's views read only their own. Null while
  // it loads; the `!simulation && simulationLoading` skeleton covers that.
  const simulation = viewSimulation.run;
  // In the shown dollars — today's from the Simulation's per-trial deflation.
  const simulationBands = simulation
    ? simulationDollars(simulation, dollarMode).percentileBands
    : null;
  // useNestEgg words the main view. A person filter shows the baseline: one person has no run.
  const ownNestEgg = simulatedOrBaseline({
    bands: simulationBands,
    baseline: nestEgg,
    targetAge: alreadyRetired ? currentAge : engineSettings.retirementAge,
    personFiltered: isPersonFiltered,
  });
  // The run's glide path, when not Balanced, is named next to its range.
  const simInputs = viewSimulation.inputs;
  const presetNote =
    simInputs && simInputs.preset !== DEFAULT_SIMULATION.preset
      ? ` · ${glidePathName(simInputs.preset)}`
      : "";
  const lastYear = result.projectionByYear.at(-1);
  const ownEnd = simulatedOrBaseline({
    bands: simulationBands,
    baseline: lastYear ? closing(lastYear) : 0,
    // The last projected year, the plan's end age: the baseline's own row.
    targetAge: lastYear?.age ?? 0,
    personFiltered: isPersonFiltered,
  });
  const [nestEggDisplay, endDisplay] = served
    ? [served.nestEgg, served.end]
    : [ownNestEgg, ownEnd];
  // The Projection's half of the reading; a person filter shows that person's money instead.
  const planBaseline =
    verdict && "holds" in verdict.baseline ? verdict.baseline : null;
  const depl = isPersonFiltered
    ? personDepletionInfo
    : (planBaseline?.failure ?? null);
  const fundingPending = !isPersonFiltered && !planBaseline;

  // A loading run shows the skeleton, never the fixed-return cards it will replace.
  if (!simulation && simulationLoading) return <HeroSkeleton />;

  if (simulation) {
    // The main view words the reading's Simulation half (none until it holds the run); the Coast
    // FIRE views show their own run's rate, not a plan verdict.
    const failureAge = simulation.distributions.failureAge;
    const survival = viewSimulation.readsOwn
      ? {
          successRate: simulation.successRate,
          tone: simulationRateTone(simulation.successRate),
          failure: failureAge && {
            reason: dominantFailureReason(simulation.failureReasonRates),
            ...state.planYearOf(yearOfAge(Math.round(failureAge.median))),
          },
        }
      : verdict && "successRate" in verdict.simulated
        ? verdict.simulated
        : null;
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <PortfolioSurvivalCard
          survival={survival}
          engineSettings={engineSettings}
          isPersonFiltered={isPersonFiltered}
          personFilterName={personFilterName}
          lastYear={lastYear?.year}
        />

        <FigureTile
          boxed
          centered
          name="Lifetime Stability"
          help={LIFETIME_STABILITY_TIPS}
          note="vs budget"
        >
          <CompactRing
            rate={simulation.budgetStabilityRate}
            tone={simulationRateTone(simulation.budgetStabilityRate)}
            size={56}
          />
        </FigureTile>

        <FigureTile
          boxed
          reading="nestEgg"
          name={
            isPersonFiltered
              ? `${personFilterName}'s Nest Egg`
              : alreadyRetired
                ? "Investments at Year End"
                : "Nest Egg at Retirement"
          }
          note={
            nestEggDisplay.kind === "simulated" ? (
              <>
                <div>
                  Range {formatCurrency(nestEggDisplay.low)} –{" "}
                  {formatCurrency(nestEggDisplay.high)}
                  {presetNote}
                </div>
                <div>
                  {fixedReturnFigure(formatCurrency(nestEggDisplay.baseline))}
                </div>
              </>
            ) : (
              <>
                {FIXED_RETURN_PLAN}
                {isPersonFiltered ? " — the simulation is household-wide" : ""}
              </>
            )
          }
        >
          {formatCurrency(
            nestEggDisplay.kind === "simulated"
              ? nestEggDisplay.median
              : nestEggDisplay.baseline,
          )}
        </FigureTile>

        <FigureTile
          boxed
          name="End Balance"
          note={
            endDisplay.kind === "simulated" ? (
              <>
                <div>
                  Range {formatCurrency(endDisplay.low)} –{" "}
                  {formatCurrency(endDisplay.high)} in {lastYear?.year ?? "?"}
                </div>
                <div>
                  {fixedReturnFigure(formatCurrency(endDisplay.baseline))}
                </div>
              </>
            ) : (
              <>
                {FIXED_RETURN_PLAN} in {lastYear?.year ?? "?"}
                {isPersonFiltered ? " — the simulation is household-wide" : ""}
              </>
            )
          }
        >
          {formatCurrency(
            endDisplay.kind === "simulated"
              ? endDisplay.median
              : endDisplay.baseline,
          )}
        </FigureTile>

        {/* Coast FIRE */}
        <CoastFireCard
          input={debouncedBaseInput}
          coastFireSimulationLoading={coastFireSimulationQuery.isFetching}
          onRunSimulation={state.startCoastFireRun}
        />
      </div>
    );
  }

  // Deterministic hero (no MC) — 4 cards including Coast FIRE
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <FigureTile
        boxed
        name={
          isPersonFiltered
            ? `${personFilterName}'s Nest Egg`
            : alreadyRetired
              ? "Investments at Year End"
              : "Nest Egg at Retirement"
        }
        note={
          <span title={retYear && state.yearText(retYear.year)}>
            {`In ${yearOfAge(alreadyRetired ? currentAge : engineSettings.retirementAge)}`}
          </span>
        }
      >
        {formatCurrency(nestEggDisplay.baseline)}
      </FigureTile>

      <FigureTile
        boxed
        name={isPersonFiltered ? `${personFilterName}'s Peak` : "Peak Balance"}
        note="Maximum projected balance"
      >
        {formatCurrency(peakBalance)}
      </FigureTile>

      <FigureTile
        boxed
        name={
          isPersonFiltered
            ? `${personFilterName}'s Funding`
            : "Funding Duration"
        }
        tone={depl ? "red" : "green"}
        note={
          !fundingPending &&
          (depl
            ? `${"reason" in depl && depl.reason !== "depleted" ? "Falls short" : "Runs out"} then`
            : `Through ${lastYear?.year ?? "?"}`)
        }
      >
        {fundingPending ? (
          <div className="bg-surface-strong/20 h-7 w-20 animate-pulse rounded" />
        ) : (
          <span title={depl ? state.yearText(depl.year) : undefined}>
            {depl ? String(depl.year) : "Lasts ✓"}
          </span>
        )}
      </FigureTile>

      <CoastFireCard input={debouncedBaseInput} />
    </div>
  );
}
