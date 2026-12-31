"use client";

/** Top-level ProjectionCard component — orchestrates the projection state hook and delegates to sub-components. */
import { useEffect, type ReactNode } from "react";
import type { DollarBasis } from "@/lib/config/enum-values";
import { ChangesByYearPanel } from "./overrides/changes-by-year-panel";
import { EngineNotices } from "./projection-card/engine-notices";
import { RecalculatingBanner } from "./projection-card/recalculating-banner";
import { ProjectionLoaderStrip } from "./projection-card/loader-strip";
import { DecumulationPanel } from "./projection-card/decumulation-panel";
import { ProjectionSlidePanels } from "./projection-card/slide-panels";
import { useProjectionReport } from "./projection-card/use-projection-report";
import { ReportControls } from "./projection-card/report-controls";
import { ProjectionResults } from "./projection-card/projection-results";
import type { SavedPicks } from "./projection-card/showing-line";
import { TableArea } from "./projection-card/table-area";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import { SK_RETIREMENT_ADJUST_OPEN } from "@/lib/constants/settings-keys";
import { useProjectionState } from "./use-projection-state";
import type { EngineContributionRate } from "./use-projection-state.types";

type ProjectionCardProps = {
  people?: { id: number; name: string; birthYear: number }[];
  onContributionRates?: (rates: EngineContributionRate[]) => void;
  accumulationBudgetProfileId?: number;
  accumulationBudgetColumn?: number;
  accumulationExpenseOverride?: number;
  parentCategoryFilter?: string;
  contributionProfileId?: number;
  salaryProfileId?: number;
  /** The Retirement Profile the Profile panel shows, threaded to
   *  every engine query so the chart and table agree with it. */
  retirementProfileId?: number | null;
  snapshotId?: number;
  /** The page's Dollars choice, shared with its other tabs. */
  dollarMode: DollarBasis;
  onDollarModeChange: (mode: DollarBasis) => void;
  /** The Portfolio Snapshot picker and the Profile panel, placed in Adjust. */
  savedSettings?: ReactNode;
  /** What those are set to, for the line beside the Adjust button. */
  savedPicks?: SavedPicks;
};

export function ProjectionCard(props: ProjectionCardProps) {
  const state = useProjectionState({
    people: props.people,
    onContributionRates: props.onContributionRates,
    accumulationBudgetProfileId: props.accumulationBudgetProfileId,
    accumulationBudgetColumn: props.accumulationBudgetColumn,
    accumulationExpenseOverride: props.accumulationExpenseOverride,
    parentCategoryFilter: props.parentCategoryFilter,
    contributionProfileId: props.contributionProfileId,
    salaryProfileId: props.salaryProfileId,
    retirementProfileId: props.retirementProfileId,
    snapshotId: props.snapshotId,
    dollarMode: props.dollarMode,
  });

  const {
    setPersonFilter,
    isPersonFiltered,
    engineQuery,
    result,
    hasIndividualAccountData,
  } = state;

  // A result with no per-person data (Simple-tax-mode MC scenarios) while a
  // person is still selected would render $0 everywhere: snap back to Joint.
  // Matches the disabled-pill guard below.
  useEffect(() => {
    if (!result || !isPersonFiltered) return;
    if (!hasIndividualAccountData) setPersonFilter("all");
  }, [result, isPersonFiltered, hasIndividualAccountData, setPersonFilter]);

  const { dollarMode, onDollarModeChange: setDollarMode } = props;
  const {
    parentCategoryFilter,
    people,
    accumulationBudgetProfileId,
    accumulationBudgetColumn,
    accumulationExpenseOverride,
  } = props;
  const report = useProjectionReport(state);
  const [adjustOpen, setAdjustOpen] = useViewChoice<boolean>(
    SK_RETIREMENT_ADJUST_OPEN,
    false,
  );

  return (
    <>
      <RecalculatingBanner state={state} />
      <div className="mb-6 space-y-6">
        <div className="space-y-6">
          <EngineNotices engineQuery={engineQuery} />
          <ReportControls state={state} report={report} />

          {/* Each section renders its skeleton or content at the same DOM
              position, so the layout never shifts while loading. */}
          <ProjectionResults
            report={report}
            state={state}
            people={people}
            dollarMode={dollarMode}
            setDollarMode={setDollarMode}
            savedSettings={props.savedSettings}
            savedPicks={props.savedPicks}
            adjustOpen={adjustOpen}
            onToggleAdjust={() => setAdjustOpen(!adjustOpen)}
          />

          {/* LOADER — full skeleton card during engine loading / action state;
              slim progress strip during MC-only loading (real content visible above) */}
          <ProjectionLoaderStrip state={state} />

          {/* TABLE — skeleton while loading or in action state, real table
              otherwise. Hidden in print for "advisor" mode, which renders
              its own simplified table. */}
          <TableArea
            reportMode={report.reportMode}
            state={state}
            people={people}
            parentCategoryFilter={parentCategoryFilter}
            accumulationBudgetProfileId={accumulationBudgetProfileId}
            accumulationBudgetColumn={accumulationBudgetColumn}
            accumulationExpenseOverride={accumulationExpenseOverride}
          />

          {/* DECUMULATION DEFAULTS */}
          <DecumulationPanel state={state} />

          {/* UNIFIED OVERRIDES */}
          <div className="print:hidden">
            <ChangesByYearPanel
              state={state}
              accumulationExpenseOverride={accumulationExpenseOverride}
            />
          </div>
        </div>
      </div>
      <ProjectionSlidePanels state={state} dollarMode={dollarMode} />
    </>
  );
}
