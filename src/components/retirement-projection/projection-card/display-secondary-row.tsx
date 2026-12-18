/** The toolbar's lenses: compare basis, fixed-return bars, income and confidence band. */
import { HelpTip } from "@/components/ui/help-tip";
import { CHART_LENSES } from "@/lib/config/display-labels/retirement-projection";
import {
  SIMULATION_BANDS,
  SIMULATION_BAND_ORDER,
} from "@/lib/config/display-labels/simulation-runs";
import {
  PillBtn,
  OnOffPills,
  LabeledPillGroup,
  ZoneSecondaryRow,
} from "../pill-btn";
import type { ProjectionState } from "../projection-table-types";
import { noRowsNote } from "../no-rows-note";

export function DisplaySecondaryRow({ state }: { state: ProjectionState }) {
  const {
    chartView,
    setChartView,
    showBars,
    setShowBars,
    showStabilityBars,
    setShowStabilityBars,
    showIncome,
    setShowIncome,
    showExampleRuns,
    setShowExampleRuns,
    fanBandRange,
    setFanBandRange,
    simulationBandsByYear,
    hasIndividualAccountData,
  } = state;
  const hasSimulation = simulationBandsByYear != null;
  const balance = chartView === "balance";
  // A cached older run carries no example runs, so the switch would draw nothing.
  const hasRuns = [...(simulationBandsByYear?.values() ?? [])].some(
    (band) => band.exampleRuns,
  );
  // The Balance chart's bars come from per-account data, which a run with no
  // account rows doesn't have, so the toggle has nothing to show.
  const baselineUnavailable = balance && !hasIndividualAccountData;
  const baselineDisabledTitle = baselineUnavailable
    ? noRowsNote(state, "balanceBars")
    : undefined;
  return (
    <ZoneSecondaryRow>
      {!balance && (
        <LabeledPillGroup
          label="Compare vs"
          helpTip={
            <HelpTip
              maxWidth={380}
              lines={[
                "Strategy: each year's portfolio withdrawal as a % of what your withdrawal strategy targets that year (its real, guardrail/raise-adjusted number — not just year 1 grown by inflation). It dips only when the money falls short, so it tracks Portfolio Survival.",
                "Budget: the spending each year delivered, as a % of your Retirement budget, which grows by your Spending raise, else inflation. Measures whether your real-world needs are met.",
                "For budget-based strategies (Fixed, Forgo, Guyton-Klinger) these two often look similar, since year-1 spending IS the budget for those — the gap opens up for portfolio-linked strategies (Constant %, Vanguard Dynamic) or once guardrails start adjusting spending away from the original budget.",
              ]}
            />
          }
        >
          <PillBtn
            active={chartView === "strategy"}
            onClick={() => setChartView("strategy")}
            label="Strategy"
          />
          <PillBtn
            active={chartView === "budget"}
            onClick={() => setChartView("budget")}
            label="Budget"
          />
        </LabeledPillGroup>
      )}
      <LabeledPillGroup label={CHART_LENSES.fixedReturn}>
        <OnOffPills
          on={balance ? showBars : showStabilityBars}
          set={balance ? setShowBars : setShowStabilityBars}
          disabled={baselineUnavailable}
          title={baselineDisabledTitle}
        />
      </LabeledPillGroup>
      {balance && (
        <LabeledPillGroup
          label="Income"
          helpTip={
            <HelpTip
              maxWidth={320}
              text="Shows the year's withdrawal from retirement accounts, before tax, and Social Security income for each retirement year. Both are on their own axis to the right, separate from the account balances the bars show. They are your strategy's real computed numbers, not estimates."
            />
          }
        >
          <OnOffPills on={showIncome} set={setShowIncome} />
        </LabeledPillGroup>
      )}
      {hasSimulation && (
        <LabeledPillGroup
          label="Confidence Band"
          helpTip={
            <HelpTip
              maxWidth={360}
              lines={[
                "Confidence bands show the range of simulation outcomes.",
                ...SIMULATION_BAND_ORDER.map((range) => (
                  <span key={range}>
                    <strong className="text-purple-300">
                      {SIMULATION_BANDS[range].share}
                    </strong>{" "}
                    — {SIMULATION_BANDS[range].name}.{" "}
                    {SIMULATION_BANDS[range].view}
                  </span>
                )),
              ]}
            />
          }
        >
          <PillBtn
            active={fanBandRange === "off"}
            onClick={() => setFanBandRange("off")}
            label="Off"
          />
          {SIMULATION_BAND_ORDER.map((range) => (
            <PillBtn
              key={range}
              active={fanBandRange === range}
              onClick={() => setFanBandRange(range)}
              label={SIMULATION_BANDS[range].share}
            />
          ))}
        </LabeledPillGroup>
      )}
      {balance && hasRuns && (
        <LabeledPillGroup
          label="Example runs"
          helpTip={<HelpTip maxWidth={320} text={CHART_LENSES.runsHelp} />}
        >
          <OnOffPills on={showExampleRuns} set={setShowExampleRuns} />
        </LabeledPillGroup>
      )}
    </ZoneSecondaryRow>
  );
}
