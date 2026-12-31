/** Form and UI state for the projection card — override forms, view toggles, and MC settings. Overrides are loaded from DB on mount. */
import { useState } from "react";
import type { AccumOverride, DecumOverride } from "./types";
import { useSavedChanges } from "./use-saved-changes";
import type { ProjectionView } from "./simulation-line-view";
import { usePersistedToggle } from "@/lib/hooks/use-persisted-setting";
import { SK_DIAG_MODE } from "@/lib/constants/settings-keys";
import { RETIREMENT_PAGE_BAND } from "@/lib/config/retirement-page-view";

/** `retirementProfileId`: the Retirement Profile the page shows, whose Changes by year these are. */
export function useProjectionFormState(retirementProfileId: number | null) {
  const {
    rows: accumOverrides,
    isEdited: accumOverridesTouched,
    setRows: setAccumOverrides,
  } = useSavedChanges<AccumOverride>("accumulation", retirementProfileId);
  const {
    rows: decumOverrides,
    isEdited: decumOverridesTouched,
    setRows: setDecumOverrides,
  } = useSavedChanges<DecumOverride>("decumulation", retirementProfileId);

  // --- View state ---
  const [projectionMode, setProjectionMode] = useState<
    "deterministic" | "monteCarlo"
  >("monteCarlo");
  const [balanceView, setBalanceView] = useState<"taxType" | "account">(
    "taxType",
  );
  const [contributionView, setContributionView] = useState<
    "account" | "taxType"
  >("account");
  const [chartView, setChartView] = useState<"balance" | "stability">(
    "balance",
  );
  const [projectionView, setProjectionView] =
    useState<ProjectionView>("baseline");
  // Coast FIRE "Custom Age" picker; `null` until the user sets a value. The
  // derived layer displays currentAge while null (unknown here at init; it
  // arrives from engineQuery).
  const [coastFireCustomAge, setCoastFireCustomAge] = useState<number | null>(
    null,
  );
  // Raw, unclamped text the "Check age" input shows while typing. Clamping
  // per keystroke would mangle multi-digit entry, so it happens only on blur /
  // "Check this age" (commitCoastFireAgeDraft in index.tsx).
  const [coastFireCustomAgeDraft, setCoastFireCustomAgeDraft] = useState<
    string | null
  >(null);
  const [showAllYears, setShowAllYears] = useState(false);
  const [showBars, setShowBars] = useState(true);
  // The Yearly Stability chart's own baseline, apart from the Balance chart's: the one
  // BASELINE pill reads/writes whichever applies to the active chart.
  const [showStabilityBars, setShowStabilityBars] = useState(true);
  // The Balance chart's income overlay (withdrawal + SS, secondary axis), off by default.
  const [showIncome, setShowIncome] = useState(false);
  const [showExampleRuns, setShowExampleRuns] = useState(false);
  const [fanBandRange, setFanBandRange] = useState<
    "off" | "p25-p75" | "p10-p90" | "p5-p95"
  >(RETIREMENT_PAGE_BAND);
  const [diagMode] = usePersistedToggle(SK_DIAG_MODE, false);
  const [showMethodology, setShowMethodology] = useState(false);
  const [showAccumMethodology, setShowAccumMethodology] = useState(false);
  const [showDecumMethodology, setShowDecumMethodology] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const [showAssumptions, setShowAssumptions] = useState(false);
  const [showModels, setShowModels] = useState(true);
  const [showLifeOverrides, setShowLifeOverrides] = useState(false);
  const [personFilter, setPersonFilter] = useState<"all" | number>("all");
  const isPersonFiltered = personFilter !== "all";
  const [_graphTooltip, _setGraphTooltip] = useState<{
    x: number;
    y: number;
    content: React.ReactNode;
  } | null>(null);

  return {
    accumOverrides,
    accumOverridesTouched,
    decumOverridesTouched,
    setAccumOverrides,
    decumOverrides,
    setDecumOverrides,
    projectionMode,
    setProjectionMode,
    balanceView,
    setBalanceView,
    contributionView,
    setContributionView,
    chartView,
    setChartView,
    projectionView,
    setProjectionView,
    coastFireCustomAge,
    setCoastFireCustomAge,
    coastFireCustomAgeDraft,
    setCoastFireCustomAgeDraft,
    showAllYears,
    setShowAllYears,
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
    diagMode,
    showMethodology,
    setShowMethodology,
    showAccumMethodology,
    setShowAccumMethodology,
    showDecumMethodology,
    setShowDecumMethodology,
    showValidation,
    setShowValidation,
    showAssumptions,
    setShowAssumptions,
    showModels,
    setShowModels,
    showLifeOverrides,
    setShowLifeOverrides,
    personFilter,
    setPersonFilter,
    isPersonFiltered,
    _graphTooltip,
    _setGraphTooltip,
  };
}

export type ProjectionFormState = ReturnType<typeof useProjectionFormState>;
