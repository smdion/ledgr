"use client";

/** Hero KPI cards — MC-adaptive 5-card grid. Unified card chrome across
 *  all metrics so the row reads as a single design language. Uses the same
 *  visual pattern as the MC summary bar in projection-mc-results.tsx. */
import { DEFAULT_SIMULATION } from "@/lib/constants";
import {
  baselineNestEgg,
  simulatedOrBaseline,
} from "@/lib/pure/retirement/nest-egg-display";
import { dominantFailureReason } from "@/lib/pure/retirement/plan-outcome";
import { simulationRateTone } from "@/lib/config/simulation-bar";
import { rowTotal } from "@/lib/pure/retirement/row-total";
import { usePlanVerdict } from "./use-plan-verdict";
import { formatCurrency, successPercentPoints } from "@/lib/utils/format";
import type { ProjectionState } from "./projection-table-types";
import { KpiCard } from "./kpi-card";
import { CompactRing, PortfolioSurvivalCard } from "./portfolio-survival-card";
import { CoastFireCard } from "@/components/retirement-projection/coast-fire-card";
import { strategyStabilityGap } from "@/lib/pure/simulation/strategy-stability-gap";
import { simulationDollars } from "@/lib/pure/simulation/dollars";
import { baselineRateNote } from "./simulation-line-view";

export function ProjectionHeroKpis({ state }: { state: ProjectionState }) {
  // The plan verdict: the main view's Portfolio Survival and Funding Duration word it.
  const verdict = usePlanVerdict(
    state.simulationQueryInput,
    state.mcQuery.dataUpdatedAt,
  );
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
  // The household's figure is the engine's retirement money — the same one
  // the dashboard shows (baselineNestEgg); a person filter shows theirs.
  const household = baselineNestEgg(
    result.projectionByYear,
    alreadyRetired ? currentAge : engineSettings.retirementAge,
  );
  const nestEgg =
    retYear && retPt
      ? deflate(retPt.balance, retYear.year)
      : household
        ? deflate(household.nominal, household.year)
        : 0;
  const peakYear = result.projectionByYear.reduce((best, yearRow) => {
    const yearB = getPersonYearTotals(yearRow)?.balance ?? rowTotal(yearRow);
    const bestB = getPersonYearTotals(best)?.balance ?? rowTotal(best);
    return deflate(yearB, yearRow.year) > deflate(bestB, best.year)
      ? yearRow
      : best;
  });
  const peakPt = getPersonYearTotals(peakYear);
  const peakBalance = deflate(
    peakPt ? peakPt.balance : rowTotal(peakYear),
    peakYear.year,
  );
  // The view's run (`viewSimulation`): Coast FIRE and Rate-Seeded read only their own. Null while
  // it loads; the `!simulation && simulationLoading` skeleton covers that.
  const simulation = viewSimulation.run;
  // In the shown dollars — today's from the Simulation's per-trial deflation.
  const simulationBands = simulation
    ? simulationDollars(simulation, dollarMode).percentileBands
    : null;
  // One rule for simulated vs baseline (nest-egg-display.ts, shared with
  // the dashboard): a person filter shows the baseline — the simulation is
  // the whole household's.
  const nestEggDisplay = simulatedOrBaseline({
    bands: simulationBands,
    baseline: nestEgg,
    targetAge: alreadyRetired ? currentAge : engineSettings.retirementAge,
    personFiltered: isPersonFiltered,
  });
  // A non-default preset of the run shown is named next to its range.
  const simInputs = viewSimulation.inputs;
  const presetNote =
    simInputs && simInputs.preset !== DEFAULT_SIMULATION.preset
      ? ` · ${simInputs.presetLabel} preset`
      : "";
  const rateNote = baselineRateNote(viewSimulation);
  const lastYear = result.projectionByYear.at(-1);
  const lastPt = lastYear ? getPersonYearTotals(lastYear) : null;
  const endDisplay = simulatedOrBaseline({
    bands: simulationBands,
    baseline: lastYear
      ? deflate(lastPt ? lastPt.balance : rowTotal(lastYear), lastYear.year)
      : 0,
    // The last projected year, the plan's end age: the same row the
    // baseline came from.
    targetAge: lastYear?.age ?? 0,
    personFiltered: isPersonFiltered,
  });
  // The Projection's half of the reading; a person filter shows that person's money instead.
  const planBaseline =
    verdict && "holds" in verdict.baseline ? verdict.baseline : null;
  const depl = isPersonFiltered
    ? personDepletionInfo
    : (planBaseline?.failure ?? null);
  const fundingPending = !isPersonFiltered && !planBaseline;

  // MC loading — show skeleton instead of flashing deterministic cards
  if (!simulation && simulationLoading) {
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

  if (simulation) {
    const strategyGap = strategyStabilityGap(simulation);
    const strategyGapUrgent = strategyGap.alert;
    // The main view words the reading's Simulation half (none until it holds the run); Coast
    // FIRE and Rate-Seeded show their own run's rate, not a plan verdict.
    const failureAge = simulation.distributions.failureAge;
    const survival = viewSimulation.readsOwn
      ? {
          successRate: simulation.successRate,
          tone: simulationRateTone(simulation.successRate),
          failure: failureAge && {
            reason: dominantFailureReason(simulation.failureReasonRates),
            year: yearOfAge(Math.round(failureAge.median)),
          },
        }
      : verdict && "successRate" in verdict.simulated
        ? verdict.simulated
        : null;
    const stabilityRing = (rate: number) => (
      <CompactRing rate={rate} tone={simulationRateTone(rate)} size={56} />
    );
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <PortfolioSurvivalCard
          survival={survival}
          engineSettings={engineSettings}
          isPersonFiltered={isPersonFiltered}
          personFilterName={personFilterName}
          lastYear={lastYear?.year}
        />

        {/* Card 2: Lifetime Income Stability */}
        <KpiCard
          label="Lifetime Income Stability"
          tooltip={[
            '% of simulated futures where income NEVER dropped below the 75% floor, in ANY year, across your entire retirement — a much stricter bar than "how does a typical year look," since it only takes one bad year, in one simulated future, to fail. See the Yearly Income Stability chart for the year-by-year detail behind this number.',
            '"vs Strategy": compares against the strategy\'s own target for each year. Measures self-consistency.',
            '"vs Budget": compares against your stated Retirement budget. Measures whether your actual needs are met.',
            "Fixed and Forgo track your Retirement budget, so the rings stay close; Guardrails and Spending Decline move away from it by design. Balance-based strategies (RMD-Based, Constant %, Endowment, Vanguard, VPW) follow the balance; the gap shows how often they cover your Retirement budget.",
            ...(strategyGapUrgent
              ? [
                  `⚠ Your money survives in ${successPercentPoints(simulation.successRate)} out of 100 simulated futures, but only ${successPercentPoints(simulation.spendingStabilityRate)} out of 100 stick to your strategy's own year-by-year target the whole way through. So in ${strategyGap.sharePoints} out of 100 simulated futures, the money lasts, yet at least one year's withdrawal falls more than 25% below that target. Open the Yearly Income Stability chart to see which years.`,
                ]
              : []),
          ]}
        >
          <div className="flex flex-1 items-center justify-center gap-4">
            <div className="flex flex-col items-center gap-1">
              {stabilityRing(simulation.spendingStabilityRate)}
              <div
                className={`text-micro flex items-center gap-0.5 ${strategyGapUrgent ? "font-medium text-red-500" : "text-faint"}`}
              >
                {strategyGapUrgent && <span>⚠</span>}
                vs strategy
              </div>
            </div>
            <div className="flex flex-col items-center gap-1">
              {stabilityRing(simulation.budgetStabilityRate)}
              <div className="text-micro text-faint">vs budget</div>
            </div>
          </div>
        </KpiCard>

        {/* Card 3: Nest Egg at Retirement */}
        <KpiCard
          label={
            isPersonFiltered
              ? `${personFilterName}'s Nest Egg`
              : alreadyRetired
                ? "Current Portfolio"
                : "Nest Egg at Retirement"
          }
        >
          <div className="text-primary text-xl font-bold tabular-nums">
            {formatCurrency(
              nestEggDisplay.kind === "simulated"
                ? nestEggDisplay.median
                : nestEggDisplay.baseline,
            )}
          </div>
          {nestEggDisplay.kind === "simulated" ? (
            <>
              <div className="text-caption text-faint mt-1 leading-tight">
                Range {formatCurrency(nestEggDisplay.low)} –{" "}
                {formatCurrency(nestEggDisplay.high)}
                {presetNote}
              </div>
              <div className="text-caption text-faint leading-tight">
                Baseline: {formatCurrency(nestEggDisplay.baseline)} ({rateNote})
              </div>
            </>
          ) : (
            <div className="text-caption text-faint mt-1 leading-tight">
              Baseline ({rateNote})
              {isPersonFiltered ? " — the simulation is household-wide" : ""}
            </div>
          )}
        </KpiCard>

        {/* Card 4: End Balance */}
        <KpiCard label="End Balance">
          <div className="text-primary text-xl font-bold tabular-nums">
            {formatCurrency(
              endDisplay.kind === "simulated"
                ? endDisplay.median
                : endDisplay.baseline,
            )}
          </div>
          {endDisplay.kind === "simulated" ? (
            <>
              <div className="text-caption text-faint mt-1 leading-tight">
                Range {formatCurrency(endDisplay.low)} –{" "}
                {formatCurrency(endDisplay.high)} in {lastYear?.year ?? "?"}
              </div>
              <div className="text-caption text-faint leading-tight">
                Baseline: {formatCurrency(endDisplay.baseline)} ({rateNote})
              </div>
            </>
          ) : (
            <div className="text-caption text-faint mt-1 leading-tight">
              Baseline ({rateNote}) in {lastYear?.year ?? "?"}
              {isPersonFiltered ? " — the simulation is household-wide" : ""}
            </div>
          )}
        </KpiCard>

        {/* Card 5: Coast FIRE */}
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
      <KpiCard
        label={
          isPersonFiltered
            ? `${personFilterName}'s Nest Egg`
            : alreadyRetired
              ? "Current Portfolio"
              : "Nest Egg at Retirement"
        }
      >
        <div className="text-primary text-xl font-bold tabular-nums">
          {formatCurrency(nestEgg)}
        </div>
        <div className="text-caption text-faint mt-1">
          {alreadyRetired
            ? `${result.projectionByYear[0]?.year} (today's $)`
            : `In ${yearOfAge(engineSettings.retirementAge)}`}
        </div>
      </KpiCard>

      <KpiCard
        label={isPersonFiltered ? `${personFilterName}'s Peak` : "Peak Balance"}
      >
        <div className="text-primary text-xl font-bold tabular-nums">
          {formatCurrency(peakBalance)}
        </div>
        <div className="text-caption text-faint mt-1">
          Maximum projected balance
        </div>
      </KpiCard>

      <KpiCard
        label={
          isPersonFiltered
            ? `${personFilterName}'s Funding`
            : "Funding Duration"
        }
      >
        {fundingPending ? (
          <div className="bg-surface-strong/20 mt-1 h-7 w-20 animate-pulse rounded" />
        ) : (
          <>
            <div
              className={`text-xl font-bold tabular-nums ${depl ? "text-red-500" : "text-green-500"}`}
            >
              {depl ? String(depl.year) : "Lasts ✓"}
            </div>
            <div className="text-caption text-faint mt-1">
              {depl
                ? `${"reason" in depl && depl.reason !== "depleted" ? "Falls short" : "Runs out"} then`
                : `Through ${lastYear?.year ?? "?"}`}
            </div>
          </>
        )}
      </KpiCard>

      {/* Coast FIRE — 4th card in deterministic mode */}
      <CoastFireCard input={debouncedBaseInput} />
    </div>
  );
}
