"use client";

/** The Relocation calculator's page: owns queries, mutations and state; sections are in `components/tools/relocation/`. */

import { useState, useMemo, useCallback } from "react";
import { skipToken } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useToday } from "@/lib/hooks/use-today";
import { calendarYear } from "@/lib/utils/date";
import { planYear } from "@/lib/utils/plan-year";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { HelpTip } from "@/components/ui/help-tip";
import { useUser, isAdmin } from "@/lib/context/user-context";
import type { RelocationScenarioParams } from "@/lib/db/schema";

import { RelocationScenariosControls } from "@/components/tools/relocation/scenarios-controls";
import { RelocationBudgetSelectors } from "@/components/tools/relocation/budget-selectors";
import { RelocationMetricsAndBanner } from "@/components/tools/relocation/metrics-and-banner";
import {
  RelocationLargePurchases,
  type PurchaseFormState,
} from "@/components/tools/relocation/large-purchases";
import {
  RelocationYearAdjustments,
  type RelocAdjFormState,
} from "@/components/tools/relocation/year-adjustments";
import { RelocationProjectionTable } from "@/components/tools/relocation/projection-table";
import { RelocationNotReady } from "@/components/tools/relocation/not-ready";
import type {
  LargePurchaseRow,
  YearAdjustmentRow,
} from "@/components/tools/relocation/types";
import {
  DEFAULT_LOAN_DOWN_PAYMENT_PERCENT,
  DEFAULT_LOAN_RATE,
  DEFAULT_LOAN_TERM_YEARS,
} from "@/lib/constants";
import { relocationRefusalText } from "@/lib/config/display-labels/relocation";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import { useCurrentArmColumn } from "./use-current-arm-column";
import { useRelocationArmBudget } from "./use-relocation-arm-budget";
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { useEffectiveSalaryProfileId } from "@/lib/hooks/use-effective-salary-profile-id";

export function ToolsContent() {
  const user = useUser();
  const currentYear = useToday().getFullYear();
  const [relocCurrentProfileId, setRelocCurrentProfileId] = useState<
    number | null
  >(null);
  const [relocCurrentCol, setRelocCurrentCol] = useState<number | null>(null);
  const [relocTargetProfileId, setRelocTargetProfileId] = useState<
    number | null
  >(null);
  const [relocTargetCol, setRelocTargetCol] = useState<number | null>(null);
  const [relocCurrentOverride, setRelocCurrentOverride] = useState<string>("");
  // Null: not picked. An empty string is a cleared amount, so the column applies.
  const [relocTargetOverride, setRelocTargetOverride] = useState<string | null>(
    null,
  );
  const [relocYearAdjustments, setRelocYearAdjustments] = useState<
    YearAdjustmentRow[]
  >([]);
  const [showRelocAllYears, setShowRelocAllYears] = useState(false);
  const [relocAdjMode, setRelocAdjMode] = useState<"manual" | "profile">(
    "manual",
  );
  const [relocAdjForm, setRelocAdjForm] = useState<RelocAdjFormState>({
    year: String(currentYear + 2),
    monthlyExpenses: "",
    profileId: "",
    budgetColumn: "0",
    notes: "",
  });
  const [relocLargePurchases, setRelocLargePurchases] = useState<
    LargePurchaseRow[]
  >([]);
  const [purchaseForm, setPurchaseForm] = useState<PurchaseFormState>({
    name: "",
    purchasePrice: "",
    purchaseYear: String(currentYear + 1),
    financed: false,
    downPaymentPercent: String(DEFAULT_LOAN_DOWN_PAYMENT_PERCENT),
    loanRate: String(DEFAULT_LOAN_RATE),
    loanTermYears: String(DEFAULT_LOAN_TERM_YEARS),
    ongoingMonthlyCost: "",
    saleProceeds: "",
  });

  const [
    relocCurrentContributionProfileId,
    setRelocCurrentContributionProfileId,
  ] = useState<number | null>(null);
  const [
    relocTargetContributionProfileId,
    setRelocTargetContributionProfileId,
  ] = useState<number | null>(null);

  // User-controlled move year (null = show comparison table + earliest viable hint)
  const [relocMoveYear, setRelocMoveYear] = useState<number | null>(null);
  const [relocMoveYearInput, setRelocMoveYearInput] = useState<string>("");
  const [selectedScenarioId, setSelectedScenarioId] = useState<number | null>(
    null,
  );
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveScenarioName, setSaveScenarioName] = useState("");

  const scenariosQuery = trpc.projection.relocationScenarios.list.useQuery();
  const utils = trpc.useUtils();
  const saveMutation = trpc.projection.relocationScenarios.save.useMutation({
    onSuccess: () => {
      utils.projection.relocationScenarios.list.invalidate();
    },
  });
  const deleteMutation = trpc.projection.relocationScenarios.delete.useMutation(
    {
      onSuccess: () => {
        utils.projection.relocationScenarios.list.invalidate();
        setSelectedScenarioId(null);
      },
    },
  );

  const budgetProfilesQuery = useBudgetProfilesList();
  const relocProfiles = budgetProfilesQuery.data ?? [];
  const relocDefaultProfileId =
    relocProfiles.find((p) => p.isActive)?.id ?? relocProfiles[0]?.id;
  const effectiveCurrentProfileId =
    relocCurrentProfileId ?? relocDefaultProfileId;
  const currentArmColumn = useCurrentArmColumn(
    relocProfiles.find((p) => p.id === effectiveCurrentProfileId),
    relocCurrentCol,
  );
  const relocationArm = useRelocationArmBudget(
    relocProfiles,
    relocDefaultProfileId,
    relocTargetProfileId,
    relocTargetCol,
    relocTargetOverride,
  );
  const relocationArmInput = relocationArm.input;

  const contributionProfilesQuery = trpc.contributionProfile.list.useQuery();
  const contributionProfiles = contributionProfilesQuery.data ?? [];
  // The first (oldest) Contribution Profile is the pre-selection until one is picked.
  const defaultContributionProfileId = contributionProfiles[0]?.id;
  const effectiveCurrentContributionProfileId =
    relocCurrentContributionProfileId ?? defaultContributionProfileId ?? null;
  const effectiveTargetContributionProfileId =
    relocTargetContributionProfileId ?? defaultContributionProfileId ?? null;

  // Both scenarios apply the active Salary Profile, as the Retirement page does.
  const { salaryProfileId: effectiveSalaryProfileId } =
    useEffectiveSalaryProfileId();

  // People for age display: the primary person's age, everyone's on hover.
  const { data: people } = trpc.people.list.useQuery();
  const peopleLookup = useMemo(
    () =>
      people?.map((p) => ({
        name: p.name,
        birthYear: calendarYear(p.dateOfBirth),
      })),
    [people],
  );
  const planBirthYear = useMemo(() => {
    const primary = getPrimaryPerson(people ?? []);
    return primary ? calendarYear(primary.dateOfBirth) : null;
  }, [people]);
  const displayAge = useCallback(
    (year: number) => (planBirthYear !== null ? year - planBirthYear : null),
    [planBirthYear],
  );
  const ageTooltip = useCallback(
    (year: number) =>
      peopleLookup && peopleLookup.length > 1
        ? planYear(year, peopleLookup).label
        : undefined,
    [peopleLookup],
  );

  // What the queries and a save send; null until the profiles and both columns are known.
  const relocInput = useMemo(
    () =>
      effectiveCurrentProfileId === undefined ||
      currentArmColumn === null ||
      relocationArmInput === null
        ? null
        : {
            currentProfileId: effectiveCurrentProfileId,
            currentBudgetColumn: currentArmColumn,
            currentExpenseOverride: relocCurrentOverride
              ? parseFloat(relocCurrentOverride)
              : null,
            ...relocationArmInput,
            yearAdjustments: relocYearAdjustments,
            largePurchases: relocLargePurchases,
            currentContributionProfileId: effectiveCurrentContributionProfileId,
            relocationContributionProfileId:
              effectiveTargetContributionProfileId,
            moveYear: relocMoveYear,
          },
    [
      effectiveCurrentProfileId,
      currentArmColumn,
      relocCurrentOverride,
      relocationArmInput,
      relocYearAdjustments,
      relocLargePurchases,
      effectiveCurrentContributionProfileId,
      effectiveTargetContributionProfileId,
      relocMoveYear,
    ],
  );

  const loadScenario = useCallback((params: RelocationScenarioParams) => {
    setRelocCurrentProfileId(params.currentProfileId);
    setRelocCurrentCol(params.currentBudgetColumn);
    setRelocCurrentOverride(
      params.currentExpenseOverride != null
        ? String(params.currentExpenseOverride)
        : "",
    );
    setRelocTargetProfileId(params.relocationProfileId);
    setRelocTargetCol(params.relocationBudgetColumn);
    setRelocTargetOverride(
      params.relocationExpenseOverride != null
        ? String(params.relocationExpenseOverride)
        : "",
    );
    setRelocYearAdjustments(
      params.yearAdjustments.map((a) => ({
        ...a,
        id: crypto.randomUUID(),
      })),
    );
    setRelocLargePurchases(
      params.largePurchases.map((p) => ({
        ...p,
        id: crypto.randomUUID(),
      })),
    );
    setRelocCurrentContributionProfileId(params.currentContributionProfileId);
    setRelocTargetContributionProfileId(params.relocationContributionProfileId);
    const loadedMoveYear = params.moveYear ?? null;
    setRelocMoveYear(loadedMoveYear);
    setRelocMoveYearInput(loadedMoveYear != null ? String(loadedMoveYear) : "");
  }, []);

  // Save, Save As and Delete: the mutations and their cache invalidation stay here.
  const handleSaveClick = useCallback(() => {
    if (selectedScenarioId) {
      const existing = scenariosQuery.data?.find(
        (s) => s.id === selectedScenarioId,
      );
      // If the query hasn't loaded yet, don't clobber the name with a placeholder.
      if (!existing || !relocInput) return;
      saveMutation.mutate({
        id: selectedScenarioId,
        name: existing.name,
        params: relocInput,
      });
    } else {
      setSaveScenarioName("");
      setShowSaveDialog(true);
    }
  }, [selectedScenarioId, scenariosQuery.data, saveMutation, relocInput]);

  const handleSaveAsClick = useCallback(() => {
    setSaveScenarioName("");
    setShowSaveDialog(true);
  }, []);

  const handleDeleteClick = useCallback(() => {
    if (!selectedScenarioId) return;
    if (confirm("Delete this saved scenario?")) {
      deleteMutation.mutate({ id: selectedScenarioId });
    }
  }, [selectedScenarioId, deleteMutation]);

  const handleSaveDialogSubmit = useCallback(() => {
    if (!saveScenarioName.trim() || !relocInput) return;
    saveMutation.mutate(
      {
        name: saveScenarioName.trim(),
        params: relocInput,
      },
      {
        onSuccess: (result) => {
          setShowSaveDialog(false);
          if (result) setSelectedScenarioId(result.id);
        },
      },
    );
  }, [saveScenarioName, saveMutation, relocInput]);

  const debouncedRelocInput = useDebouncedValue(relocInput, 600);
  // Both read a budget's linked lines under the same Salary Profile.
  const relocQueryInput = debouncedRelocInput
    ? { ...debouncedRelocInput, salaryProfileId: effectiveSalaryProfileId }
    : skipToken;
  const relocQuery = trpc.projection.computeRelocationAnalysis.useQuery(
    relocQueryInput,
    { placeholderData: (prev) => prev },
  );
  const relocFiQuery = trpc.projection.computeRelocationFiProjection.useQuery(
    relocQueryInput,
    { placeholderData: (prev) => prev },
  );
  // The projection can't run: the engine figures wait for what the notice names.
  const relocFiState = relocFiQuery.data;
  const relocNotConfigured =
    relocFiState && "notConfigured" in relocFiState
      ? relocFiState.notConfigured
      : null;
  const relocRefused =
    relocFiState && "refused" in relocFiState ? relocFiState.refused : null;
  const relocFi =
    relocFiState &&
    !("notConfigured" in relocFiState) &&
    !("refused" in relocFiState)
      ? relocFiState
      : null;
  // The last answer stays held while the next loads; the cards and the table don't show it.
  const engineResult =
    relocFiQuery.isPending || relocFiQuery.isFetching ? undefined : relocFi;

  return (
    <div>
      <PageHeader
        title="Relocation"
        subtitle="Financial analysis and decision-making tools."
      />

      <Card
        title={
          <>
            Relocation Analysis
            <HelpTip text="Compare how moving to a new area would affect your expenses, what is left over after spending, and retirement readiness" />
          </>
        }
        className="mb-6"
      >
        <RelocationScenariosControls
          scenarios={scenariosQuery.data ?? []}
          selectedScenarioId={selectedScenarioId}
          setSelectedScenarioId={setSelectedScenarioId}
          loadScenario={loadScenario}
          isAdmin={isAdmin(user)}
          saveIsPending={saveMutation.isPending}
          canSave={relocInput !== null}
          deleteIsPending={deleteMutation.isPending}
          onSaveClick={handleSaveClick}
          onSaveAsClick={handleSaveAsClick}
          onDeleteClick={handleDeleteClick}
          showSaveDialog={showSaveDialog}
          setShowSaveDialog={setShowSaveDialog}
          saveScenarioName={saveScenarioName}
          setSaveScenarioName={setSaveScenarioName}
          onSaveDialogSubmit={handleSaveDialogSubmit}
        />
        {relocQuery.data?.scenarios && relocInput ? (
          <div className="space-y-4">
            <RelocationBudgetSelectors
              scenarios={relocQuery.data.scenarios}
              effectiveCurrentProfileId={relocInput.currentProfileId}
              setRelocCurrentProfileId={setRelocCurrentProfileId}
              relocCurrentCol={relocInput.currentBudgetColumn}
              setRelocCurrentCol={setRelocCurrentCol}
              relocCurrentOverride={relocCurrentOverride}
              setRelocCurrentOverride={setRelocCurrentOverride}
              effectiveTargetProfileId={relocInput.relocationProfileId}
              setRelocTargetProfileId={setRelocTargetProfileId}
              relocTargetCol={relocInput.relocationBudgetColumn}
              setRelocTargetCol={setRelocTargetCol}
              relocTargetOverride={relocationArm.customAmount}
              setRelocTargetOverride={setRelocTargetOverride}
              contributionProfiles={contributionProfiles}
              effectiveCurrentContributionProfileId={
                effectiveCurrentContributionProfileId
              }
              setRelocCurrentContributionProfileId={
                setRelocCurrentContributionProfileId
              }
              effectiveTargetContributionProfileId={
                effectiveTargetContributionProfileId
              }
              setRelocTargetContributionProfileId={
                setRelocTargetContributionProfileId
              }
            />

            {relocNotConfigured && (
              <NotConfiguredNotice reason={relocNotConfigured} />
            )}

            {/* Planned Move Year input */}
            <div className="flex items-center gap-3">
              <label className="text-muted text-sm whitespace-nowrap">
                Planned Move Year
              </label>
              <input
                aria-label="Planned Move Year"
                type="number"
                className="w-24 rounded border px-2 py-1 text-sm"
                placeholder={
                  relocFi?.earliestRelocateYear != null
                    ? String(relocFi.earliestRelocateYear)
                    : "—"
                }
                value={relocMoveYearInput}
                min={currentYear}
                max={2100}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRelocMoveYearInput(raw);
                  const parsed = parseInt(raw, 10);
                  setRelocMoveYear(
                    !isNaN(parsed) && parsed >= 1900 && parsed <= 2100
                      ? parsed
                      : null,
                  );
                }}
              />
              {relocMoveYear !== null && (
                <button
                  className="text-muted hover:text-secondary text-xs"
                  onClick={() => {
                    setRelocMoveYear(null);
                    setRelocMoveYearInput("");
                  }}
                >
                  Clear
                </button>
              )}
              {relocFi?.earliestRelocateYear != null &&
                relocMoveYear === null && (
                  <span className="text-faint text-xs">
                    Earliest viable: {relocFi.earliestRelocateYear} (age{" "}
                    {relocFi.earliestRelocateAge})
                  </span>
                )}
            </div>

            {relocRefused ? (
              <p
                role="note"
                className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-600"
              >
                {relocationRefusalText(relocRefused)}
              </p>
            ) : (
              <RelocationMetricsAndBanner
                result={relocQuery.data.result}
                engineResult={engineResult}
                moveYear={relocMoveYear}
              />
            )}

            <RelocationLargePurchases
              result={relocRefused ? null : relocQuery.data.result}
              engineResult={engineResult}
              relocLargePurchases={relocLargePurchases}
              setRelocLargePurchases={setRelocLargePurchases}
              purchaseForm={purchaseForm}
              setPurchaseForm={setPurchaseForm}
            />

            <RelocationYearAdjustments
              profiles={relocQuery.data.scenarios.relocation.budgetProfiles}
              relocYearAdjustments={relocYearAdjustments}
              setRelocYearAdjustments={setRelocYearAdjustments}
              relocAdjMode={relocAdjMode}
              setRelocAdjMode={setRelocAdjMode}
              relocAdjForm={relocAdjForm}
              setRelocAdjForm={setRelocAdjForm}
            />

            {!relocRefused && (
              <RelocationProjectionTable
                showRelocAllYears={showRelocAllYears}
                setShowRelocAllYears={setShowRelocAllYears}
                relocYearAdjustments={relocYearAdjustments}
                relocLargePurchases={relocLargePurchases}
                peopleLookup={peopleLookup}
                displayAge={displayAge}
                ageTooltip={ageTooltip}
                engineResult={engineResult}
                moveYear={relocMoveYear}
              />
            )}
          </div>
        ) : (
          <RelocationNotReady query={relocQuery} />
        )}
      </Card>
    </div>
  );
}
