"use client";

/**
 * What-If sandbox (salary → take-home → budget → leftover → savings) built from the real
 * components; every figure comes from budget.computeActiveSummary. Only Make real, Duplicate
 * Profile and Save as Plan write (`amountsOnly`, `sandbox`+`onLocalChange`); the rest is local.
 */

import { useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useScenario } from "@/lib/context/scenario-context";
import { isAdmin, useUser } from "@/lib/context/user-context";
import {
  countedPeople,
  employerMatchIn,
  householdSavings,
} from "@/lib/pure/contributions/savings-rate";
import { toast } from "@/lib/hooks/use-toast";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { PROJECTION_DEBOUNCE_MS } from "@/lib/constants";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { keptExtraPaychecks } from "@/lib/pure/paycheck/extra-paycheck-pay";
import { currentMonthKey } from "@/lib/utils/date-keys";
import { useToday } from "@/lib/hooks/use-today";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { usePaycheckPersonViews } from "@/lib/hooks/use-paycheck-person-views";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import {
  useBudgetDerivedData,
  type SavingsGoalEntry,
} from "../../../app/(dashboard)/budget/use-budget-derived-data";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { useSandboxState } from "./use-what-if-sandbox";
import { useWhatIfMakeReal } from "./use-what-if-make-real";
import { WhatIfPickers } from "./what-if-pickers";
import { TaxYearChips } from "@/components/paycheck/tax-year-chips";
import { WhatIfSalaryStep } from "./what-if-salary-step";
import { WhatIfContributionsStep } from "./what-if-contributions-step";
import { WhatIfBudgetStep } from "./what-if-budget-step";
import { WhatIfSavingsStep } from "./what-if-savings-step";
import { WhatIfSaveActions } from "./what-if-save-actions";
import { WhatIfMakeRealPanel } from "./what-if-make-real-panel";

export function WhatIfTab() {
  const canSave = isAdmin(useUser());
  const utils = trpc.useUtils();

  // ── Profile lists + defaults (the active profiles) ──
  const { data: budgetProfiles } = useBudgetProfilesList();
  const { data: contributionProfiles } =
    trpc.contributionProfile.list.useQuery();
  const { data: salaryProfiles } = trpc.salaryProfile.list.useQuery();

  const [activeContributionSetting] = useActiveContributionProfile();
  const [activeSalarySetting] = useActiveSalaryProfile();
  const activeBudgetProfileId =
    budgetProfiles?.find((p) => p.isActive)?.id ?? null;

  const { profileId: defaultBudgetId } = useEffectiveProfileId("budget", {
    validIds: budgetProfiles?.map((p) => p.id),
    localSelection: null,
    activeProfileId: activeBudgetProfileId,
  });
  const { profileId: defaultContributionId } = useEffectiveProfileId(
    "contribution",
    {
      validIds: contributionProfiles?.map((p) => p.id),
      localSelection: null,
      activeProfileId: activeContributionSetting,
    },
  );
  const { profileId: defaultSalaryId } = useEffectiveProfileId("salary", {
    validIds: salaryProfiles?.map((p) => p.id),
    localSelection: null,
    activeProfileId: activeSalarySetting,
  });

  // ── The three local pickers (plain state; null = "use the default") ──
  const [pickedBudgetId, setPickedBudgetId] = useState<number | null>(null);
  const [pickedContributionId, setPickedContributionId] = useState<
    number | null
  >(null);
  const [pickedSalaryId, setPickedSalaryId] = useState<number | null>(null);

  const budgetId = pickedBudgetId ?? defaultBudgetId;
  const [activeRetirementId] = useActiveRetirementProfile();
  const contribId = pickedContributionId ?? defaultContributionId;
  const salaryId = pickedSalaryId ?? defaultSalaryId;

  // ── Sandbox edit state (salary/bonus + budget item drafts) ──
  const sandbox = useSandboxState(salaryId, budgetId);

  // ── Tax year: the sandbox's own (none: the as-of year's), NOT Paycheck's ──
  const [taxYear, setTaxYear] = useState<number | undefined>(undefined);

  // ── Paycheck panel ──
  const { viewMode } = useScenario();
  // Year to date is what was really paid in the picked year: the active profiles, with no edits.
  const real = usePaycheckPersonViews({
    contributionProfileId: defaultContributionId,
    salaryProfileId: defaultSalaryId,
    taxYearOverride: taxYear,
  });
  const whatIf = usePaycheckPersonViews({
    contributionProfileId: contribId,
    salaryProfileId: salaryId,
    taxYearOverride: taxYear,
    sandboxSalaryEntries: sandbox.salaryEntries,
    sandboxDeductionEdits: sandbox.sandboxDeductionEdits,
    sandboxDeductionAdditions: sandbox.sandboxDeductionAdditions,
    sandboxContribActiveFields: sandbox.sandboxContribActiveFields,
    sandboxContribAdditions: sandbox.sandboxContribAdditions,
  });
  const { views, isLoading, rawData } = whatIf;
  const noPayText = rawData?.lacksSalaryProfile
    ? "No Salary Profile is active, so there is no pay to preview."
    : "No active jobs to preview.";
  const shown = viewMode === "ytd" ? real : whatIf;
  const { contributions } = shown;

  // ── Budget panel ──
  // The tab's picks, else the active ids (null while loading = none).
  const selection = useMemo(
    () => ({
      contribution: contribId ?? activeContributionSetting,
      salary: salaryId ?? activeSalarySetting,
    }),
    [contribId, salaryId, activeContributionSetting, activeSalarySetting],
  );

  // The column picked here, else the one picked on Budget. A pick here is the sandbox's own:
  // it never writes the setting.
  const [savedColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  const [pickedColumn, setPickedColumn] = useState<number | null>(null);
  const selectedColumn = pickedColumn ?? savedColumn;
  // Debounced: some sandbox editors update on every keystroke, and each new
  // input is a real server round trip (computeActiveSummary).
  const computeActiveSummaryInput = useDebouncedValue(
    {
      selectedColumn,
      selection,
      ...(budgetId != null ? { profileId: budgetId } : {}),
      ...(Object.keys(sandbox.salaryEntries).length > 0
        ? { sandboxSalaryEntries: sandbox.salaryEntries }
        : {}),
      ...(sandbox.itemAmountActiveFields.length > 0
        ? { itemAmountActiveFields: sandbox.itemAmountActiveFields }
        : {}),
      ...(sandbox.sandboxDeductionEdits.length > 0
        ? { sandboxDeductionEdits: sandbox.sandboxDeductionEdits }
        : {}),
      ...(sandbox.sandboxDeductionAdditions.length > 0
        ? { sandboxDeductionAdditions: sandbox.sandboxDeductionAdditions }
        : {}),
      ...(Object.keys(sandbox.sandboxContribActiveFields).length > 0
        ? { sandboxContribActiveFields: sandbox.sandboxContribActiveFields }
        : {}),
      ...(sandbox.sandboxContribAdditions.length > 0
        ? { sandboxContribAdditions: sandbox.sandboxContribAdditions }
        : {}),
    },
    PROJECTION_DEBOUNCE_MS,
  );
  const { data: budgetData } = trpc.budget.computeActiveSummary.useQuery(
    computeActiveSummaryInput,
    { enabled: budgetId != null },
  );
  const { data: resolvedSavingsGoals } =
    trpc.savings.goalProfileAllocations.list.useQuery(
      { profileId: budgetId! },
      { enabled: budgetId != null },
    );
  const savingsGoals: SavingsGoalEntry[] | undefined =
    resolvedSavingsGoals?.map((g) => ({
      id: g.goalId,
      name: g.name,
      isActive: true,
      monthlyContribution: g.monthlyContribution,
      allocationPercent: g.allocationPercent,
    }));

  const {
    cols,
    categoryNames,
    visibleCategories,
    hasMoreCategories,
    getCatTotals,
    matchContribution,
    allColumnResults,
    apiActualsMap,
  } = useBudgetDerivedData({
    data: budgetData,
    savingsGoals,
    apiActualsData: null,
    contributionProfileId: selection.contribution,
    salaryProfileId: selection.salary,
    editMode: true,
    getDraft: sandbox.getDraft,
    // No pagination in the sandbox — a "load more" sentinel that never
    // triggers (no scroll container to observe) would just hide categories.
    visibleCount: 9999,
  });
  const activeColumn = clampBudgetColumn(
    { columnLabels: cols },
    selectedColumn,
  );

  // ── Leftover: net income − this column's budget total ──
  const netMonthlyIncome =
    budgetData && "netMonthlyIncome" in budgetData
      ? (budgetData.netMonthlyIncome ?? null)
      : null;
  const budgetTotal = allColumnResults?.[activeColumn]?.totalMonthly ?? null;
  const leftover =
    netMonthlyIncome != null && budgetTotal != null
      ? netMonthlyIncome - budgetTotal
      : null;
  // The extra paychecks this real month holds, whatever is picked here. A
  // separate annotation; never folded into income or leftover.
  const { data: extraPaycheckJobs } =
    trpc.savings.extraPaycheckRouting.list.useQuery();
  const thisMonth = currentMonthKey(useToday());
  const budgetIncomeAdjustmentThisMonth = extraPaycheckJobs
    ? keptExtraPaychecks(extraPaycheckJobs, thisMonth)
    : null;

  // ── Sandbox-local Budget table wiring (amounts-only, no live mutation) ──
  const sentinelRef = useRef<HTMLTableRowElement>(null);
  const noop = () => {};
  // Session-local only (not persisted like the real Budget tab's
  // `budget_name_col_width` setting) — same 192px starting point, same
  // drag-to-resize interaction, just doesn't write anywhere.
  const [nameColWidth, setNameColWidth] = useState(192);
  const resizeStartRef = useRef<{ startX: number; startW: number } | null>(
    null,
  );
  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = nameColWidth;
    resizeStartRef.current = { startX, startW };
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      setNameColWidth(Math.max(120, Math.min(400, startW + delta)));
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      resizeStartRef.current = null;
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };
  const budgetPageContextValue = useMemo(
    () => ({
      profileId: budgetId,
      cols,
      activeColumn,
      apiService: null,
      apiSyncedProfile: null,
      apiLinkedColumnIndex: null,
      showApiColumn: false,
      // Safe here specifically because amountsOnly (below) has already
      // neutered everything else canEdit would otherwise unlock.
      canEdit: true,
      editMode: true,
      setEditMode: noop,
      amountsOnly: true,
    }),
    [budgetId, cols, activeColumn],
  );

  // ── Save actions ──
  const [duplicateName, setDuplicateName] = useState("");
  const [planName, setPlanName] = useState("");
  const duplicateProfile = trpc.budget.duplicateProfile.useMutation({
    onSuccess: (created) => {
      void utils.invalidate();
      setDuplicateName("");
      toast.success(`Created budget profile "${created.name}"`);
    },
    onError: (err) => toast.error(err.message || "Failed to duplicate profile"),
  });
  const createPlan = trpc.settings.scenarios.create.useMutation({
    onSuccess: (created) => {
      utils.settings.scenarios.list.invalidate();
      setPlanName("");
      toast.success(`Created Plan "${created.name}"`);
    },
    onError: (err) => toast.error(err.message || "Failed to create Plan"),
  });

  const makeReal = useWhatIfMakeReal(sandbox, contribId);

  const budgetProfileName =
    budgetProfiles?.find((p) => p.id === budgetId)?.name ?? "";
  const contributionProfileName =
    contributionProfiles?.find((p) => p.id === contribId)?.name ?? null;
  const salaryProfileName =
    salaryProfiles?.find((p) => p.id === salaryId)?.name ?? null;

  // The household's year in the header's view, as Contributions totals it.
  const contributionTotals = useMemo(() => {
    if (!contributions) return null;
    const { people, jointAccountTypes } = contributions;
    const savings = (excludeMatch: boolean) =>
      householdSavings(countedPeople(people), jointAccountTypes, viewMode, {
        excludeMatch,
      });
    const own = savings(true);
    return { own: own.total, match: employerMatchIn(savings(false), own) };
  }, [contributions, viewMode]);

  const editedAmountCount = sandbox.budgetDrafts.size;
  const duplicateLabel = duplicateProfile.isPending
    ? "Duplicating…"
    : editedAmountCount > 0
      ? `Save as new profile (${editedAmountCount} edited amount${editedAmountCount === 1 ? "" : "s"})`
      : "Duplicate Profile";

  const salaryEditCount = Object.values(sandbox.salaryEntries).filter(
    (e) => e.salary !== undefined,
  ).length;
  const planLabel = createPlan.isPending ? "Saving…" : "Save as Plan";
  const planProfiles =
    salaryId != null &&
    contribId != null &&
    budgetId != null &&
    activeRetirementId != null
      ? {
          salaryProfileId: salaryId,
          contributionProfileId: contribId,
          budgetProfileId: budgetId,
          retirementProfileId: activeRetirementId,
        }
      : null;

  return (
    <div className="space-y-5">
      {/* ── Pickers ── */}
      <WhatIfPickers
        budgetId={budgetId}
        budgetProfiles={budgetProfiles}
        contribId={contribId}
        contributionProfiles={contributionProfiles}
        salaryId={salaryId}
        salaryProfiles={salaryProfiles}
        sandbox={sandbox}
        setPickedBudgetId={setPickedBudgetId}
        setPickedContributionId={setPickedContributionId}
        setPickedSalaryId={setPickedSalaryId}
        taxYearChips={<TaxYearChips choice={rawData} onPick={setTaxYear} />}
      />

      {/* ── Step 1: Salary/bonus edits ── */}
      <WhatIfSalaryStep
        netMonthlyIncome={netMonthlyIncome}
        paycheckLoading={isLoading}
        salaryProfileName={salaryProfileName}
        sandbox={sandbox}
        views={views}
        noPayText={noPayText}
        shownPay={shown.views}
        viewMode={viewMode}
        pickedYear={taxYear}
      />

      {/* ── Step 2: Contribution accounts + deductions — both resolve via
          the Contribution Profile now (paycheck_deductions carries no
          amount of its own, see DESIGN.md's Salary Profile layer section) ── */}
      <WhatIfContributionsStep
        contributionProfileName={contributionProfileName}
        contributionTotals={contributionTotals}
        viewMode={viewMode}
        pickedYear={taxYear}
        makeRealPendingId={makeReal.pendingId}
        onMakeAccountReal={canSave ? makeReal.startAccount : undefined}
        onMakeDeductionReal={canSave ? makeReal.makeDeductionReal : undefined}
        paycheckLoading={isLoading}
        sandbox={sandbox}
        views={views}
        noPayText={noPayText}
      />

      {/* ── Step 3: Budget vs. net income ── */}
      <WhatIfBudgetStep
        activeColumn={activeColumn}
        allColumnResults={allColumnResults}
        apiActualsMap={apiActualsMap}
        budgetIncomeAdjustmentThisMonth={budgetIncomeAdjustmentThisMonth}
        budgetPageContextValue={budgetPageContextValue}
        budgetProfileName={budgetProfileName}
        budgetTotal={budgetTotal}
        categoryNames={categoryNames}
        cols={cols}
        getCatTotals={getCatTotals}
        hasMoreCategories={hasMoreCategories}
        leftover={leftover}
        matchContribution={matchContribution}
        nameColWidth={nameColWidth}
        netMonthlyIncome={netMonthlyIncome}
        noop={noop}
        onResizeStart={onResizeStart}
        sandbox={sandbox}
        sentinelRef={sentinelRef}
        setActiveColumn={setPickedColumn}
        visibleCategories={visibleCategories}
      />

      {/* ── Step 4: Savings from what's left over ── */}
      <WhatIfSavingsStep
        activeColumn={activeColumn}
        budgetId={budgetId}
        cols={cols}
        leftover={leftover}
        setPickedBudgetId={setPickedBudgetId}
      />

      {/* ── Save actions ── */}
      <WhatIfSaveActions
        budgetId={budgetId}
        budgetProfileName={budgetProfileName}
        canSave={canSave}
        createPlan={createPlan}
        duplicateLabel={duplicateLabel}
        duplicateName={duplicateName}
        duplicateProfile={duplicateProfile}
        planLabel={planLabel}
        planName={planName}
        planProfiles={planProfiles}
        salaryEditCount={salaryEditCount}
        sandbox={sandbox}
        setDuplicateName={setDuplicateName}
        setPlanName={setPlanName}
      />

      <WhatIfMakeRealPanel makeReal={makeReal} />
    </div>
  );
}
