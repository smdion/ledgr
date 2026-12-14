/** The toolbar's lenses: compare basis, fixed-return bars, income and confidence band. */
import { HelpTip } from "@/components/ui/help-tip";
import { CHART_LENSES } from "@/lib/config/display-labels";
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
                "Strategy: each year's spending as a % of what your withdrawal strategy actually targets that year (its real, guardrail/raise-adjusted number — not just year 1 grown by inflation). Measures self-consistency: is the strategy delivering what it promised itself?",
                "Budget: the same spending, but as a % of your stated Retirement budget instead. Measures whether your real-world needs are met.",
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
                <span key="p25">
                  <strong className="text-purple-300">50%</strong> — Middle 50%
                  of outcomes. Tightest view, shows the most likely range.
                </span>,
                <span key="p10">
                  <strong className="text-purple-300">80%</strong> — Middle 80%
                  of outcomes. Includes moderately good and bad scenarios.
                </span>,
                <span key="p5">
                  <strong className="text-purple-300">90%</strong> — Middle 90%
                  of outcomes. Widest view.
                </span>,
              ]}
            />
          }
        >
          <PillBtn
            active={fanBandRange === "off"}
            onClick={() => setFanBandRange("off")}
            label="Off"
          />
          <PillBtn
            active={fanBandRange === "p25-p75"}
            onClick={() => setFanBandRange("p25-p75")}
            label="50%"
          />
          <PillBtn
            active={fanBandRange === "p10-p90"}
            onClick={() => setFanBandRange("p10-p90")}
            label="80%"
          />
          <PillBtn
            active={fanBandRange === "p5-p95"}
            onClick={() => setFanBandRange("p5-p95")}
            label="90%"
          />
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
