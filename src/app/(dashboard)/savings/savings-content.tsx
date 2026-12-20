"use client";

/** Savings goals tracking page showing progress, contributions, and projected completion dates. */

import { useRouter } from "next/navigation";
import { focusHref } from "@/lib/config/focus-topics";
import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useFocusMatch, useFocusedState } from "@/lib/hooks/use-focus";
import { useScrollToFocus } from "@/components/ui/focus-target";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { trpc } from "@/lib/trpc";
import { useUser, hasPermission } from "@/lib/context/user-context";
import { PageHeader } from "@/components/ui/page-header";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, tabPanelProps } from "@/components/ui/tabs";
import { useSavingsProjectionYears } from "@/lib/hooks/use-savings-projection-years";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useLocalStorageSet } from "@/app/(dashboard)/savings/use-local-storage-set";
import { SummaryCards } from "@/components/savings/summary-cards";
import { NewFundFormCard } from "@/components/savings/new-fund-form-card";
import { canHoldGoals } from "@/lib/pure/savings/emergency-fund-mark";
import { useToday } from "@/lib/hooks/use-today";
import { WarningBox } from "@/components/ui/warning-lines";
import { renderPoolGrowthLine } from "./pool-growth-line";
import { goalProjectionsOf, poolByYearOf } from "./savings-projections";
import { useNewFund } from "./use-new-fund";
import { BudgetCapacityBar } from "@/components/savings/budget-capacity-bar";
import { ExtraPaycheckRulesEditor } from "@/components/savings/extra-paycheck-rules-editor";
import { UpcomingGoals } from "@/components/savings/upcoming-goals";
import {
  FundManagementSection,
  type FundManagementCallbacks,
} from "@/components/savings/fund-management-section";
import { AllocationEditorSection } from "@/components/savings/allocation-editor-section";
import { SavingsTrajectoryTable } from "@/components/savings/savings-trajectory-table";
import { AllTransactionsTab } from "@/components/savings/transactions/all-transactions-tab";
import {
  ApiSyncSection,
  useApiSync,
} from "@/components/savings/api-sync-section";
import { ProjectionImpactBar } from "@/components/savings/projection-impact-bar";
import { syncedBalancesByFund } from "@/components/savings/goal-target-preview";
import { CardBoundary } from "@/components/dashboard/utils";
import { useUpdatePlannedTx } from "@/components/savings/use-update-planned-tx";
import {
  buildSavingsPool,
  computeMaxMonthlyFunding,
  deriveBudgetMonthlyTotal,
  type CapacityPerson,
} from "@/lib/pure/savings/savings-capacity";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import {
  EditLockToggle,
  EDIT_LOCK_KEYS,
  useEditLock,
} from "@/components/ui/edit-lock-toggle";
import {
  SK_BUDGET_ACTIVE_COLUMN,
  SK_EFUND_BUDGET_COLUMN,
} from "@/lib/constants/settings-keys";

// Code-split Recharts-heavy children: loads on page mount, outside the savings
// page chunk; ssr:false because Recharts isn't SSR-friendly.
const SavingsTrajectoryChart = dynamic(
  () =>
    import("@/components/savings/savings-trajectory-chart").then((m) => ({
      default: m.SavingsTrajectoryChart,
    })),
  { loading: () => <SkeletonChart />, ssr: false },
);

export function SavingsContent() {
  const now = useToday();
  const user = useUser();
  const canEdit = hasPermission(user, "savings");
  // The Budget page's four profile tabs share this lock, so locking this data
  // on one page locks it on the other.
  const [savingsAllocationsLocked, toggleSavingsAllocationsLocked] =
    useEditLock(EDIT_LOCK_KEYS.profileEditLocked);

  // ── Persisted settings ──
  const [efundBudgetColumn, setEfundBudgetColumn] = useIntegerSetting(
    SK_EFUND_BUDGET_COLUMN,
    -1,
  );
  const [budgetColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  const [projectionYears, setProjectionYears] = useSavingsProjectionYears();
  const [activeContributionProfileId] = useActiveContributionProfile();
  // Fetch contribution profiles list for subtitle display.
  const { data: contributionProfilesList } =
    trpc.contributionProfile.list.useQuery();

  // ── Shared queries ──
  const efundTierInput =
    efundBudgetColumn >= 0
      ? { budgetTierOverride: efundBudgetColumn }
      : undefined;
  const summary = trpc.savings.computeSummary.useQuery(efundTierInput);
  const { data } = summary;
  const { data: reimbursementsData } =
    trpc.savings.listEfundReimbursements.useQuery();
  const apiBalancesQuery = trpc.savings.listApiBalances.useQuery();
  const apiBalancesData = apiBalancesQuery.data;
  const { data: apiCategoriesData } = trpc.budget.listApiCategories.useQuery();

  // Independent Salary Profile axis — the active one.
  const [activeSalaryProfileId] = useActiveSalaryProfile();
  // The active ids, sent explicitly (null while loading = none).
  const paySelection = {
    contribution: activeContributionProfileId,
    salary: activeSalaryProfileId,
  };
  const { data: budgetData } = trpc.budget.computeActiveSummary.useQuery({
    selectedColumn: budgetColumn,
    selection: paySelection,
  });
  const { data: budgetProfilesList } = useBudgetProfilesList();

  // The active profiles — the same ones computeActiveSummary and the Budget
  // page use, so budget item $ amounts, this page's pool and the payroll
  // breakdown never disagree.
  const paycheckInput = {
    ...(activeContributionProfileId != null
      ? { contributionProfileId: activeContributionProfileId }
      : {}),
    ...(activeSalaryProfileId != null
      ? { salaryProfileId: activeSalaryProfileId }
      : {}),
  };
  const { data: paycheckData } = trpc.paycheck.computeSummary.useQuery(
    Object.keys(paycheckInput).length > 0 ? paycheckInput : undefined,
  );

  // ── Budget leftover ──
  const budgetMonthlyTotal = deriveBudgetMonthlyTotal(budgetData);
  const maxMonthlyFunding =
    paycheckData && budgetMonthlyTotal !== null
      ? computeMaxMonthlyFunding(
          paycheckData.people as CapacityPerson[],
          budgetMonthlyTotal,
        )
      : null;

  // Pull In New Pay / Update % read the active budget profile, as the page does.
  const activeProfileId =
    budgetProfilesList?.find((p) => p.isActive)?.id ?? null;

  // The profiles this preview used, threaded into the recalculate and
  // lock-in mutations so their live pool matches it.
  const recalcIncomeParams = {
    ...(activeContributionProfileId != null
      ? { contributionProfileId: activeContributionProfileId }
      : {}),
    ...(activeSalaryProfileId != null
      ? { salaryProfileId: activeSalaryProfileId }
      : {}),
    selection: paySelection,
  };

  // ── Cross-section coordination ──
  const apiSync = useApiSync();
  const [editingMonth, setEditingMonth] = useState<Date | null>(null);
  const [hiddenGoalIds, setHiddenGoalIds] = useLocalStorageSet(
    "ledgr:savings:hiddenFunds",
  );

  const handleToggleGoalColumn = (id: number) => {
    const s = new Set(hiddenGoalIds);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setHiddenGoalIds(s);
  };
  const [projectionView, setProjectionView] = useState<"table" | "chart">(
    "table",
  );
  // Links can open a tab (lib/config/focus-topics) — extra-paycheck
  // routing is set up only under Plan → Paychecks & Growth.
  const [masterTab, setMasterTab] = useFocusedState("savingsMasterTab", "plan");
  const [editTab, setEditTab] = useFocusedState(
    "savingsEditTab",
    "allocations",
  );
  const router = useRouter();
  const extraPaychecksRef = useRef<HTMLDivElement>(null);
  useScrollToFocus(extraPaychecksRef, useFocusMatch("extraPaychecks") !== null);

  const {
    showNewFund,
    setShowNewFund,
    newFund,
    setNewFund,
    createGoal,
    createFund,
  } = useNewFund();
  const { onUpdateTx: updateTxFn, isPending: updateTxPending } =
    useUpdatePlannedTx();

  // ── Ref for FundManagementSection callbacks (goal updates used by other sections) ──
  const fundCallbacksRef = useRef<FundManagementCallbacks | null>(null);

  // ── Loading / error states ──
  if (queryPending(summary)) {
    return (
      <QueryBoundary
        query={summary}
        what="savings data"
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/3" />
            <SkeletonChart height={256} />
          </div>
        }
      />
    );
  }
  if (!data)
    return (
      <EmptyState
        message="No savings data available."
        hint="Create a savings fund to start tracking goals."
      />
    );

  const {
    savings,
    efund,
    goals: rawGoals,
    plannedTransactions,
    allocationOverrides,
    budgetTierLabels,
    efundTierIndex,
  } = data;

  // ── Shared derived state ──
  const pool = buildSavingsPool(rawGoals, maxMonthlyFunding);
  const goalById = new Map(rawGoals.map((g) => [g.id, g]));

  const childGoalsByParent = new Map<number, typeof rawGoals>();
  for (const g of rawGoals) {
    if (g.parentGoalId) {
      const children = childGoalsByParent.get(g.parentGoalId) ?? [];
      children.push(g);
      childGoalsByParent.set(g.parentGoalId, children);
    }
  }

  const apiBalanceMap = syncedBalancesByFund(apiBalancesQuery);

  // ── Budget frequency note for help text ──
  const budgetNote = (() => {
    if (!paycheckData) return undefined;
    const notes = paycheckData.people
      .filter((d) => d.paycheck && d.job)
      .map((d) => (d as { budgetNote?: string }).budgetNote)
      .filter(Boolean);
    return notes.length > 0 ? notes.join("; ") : undefined;
  })();

  // ── Projection months ──
  const projectionMonths = projectionYears * 12;
  const monthDates: Date[] = [];
  for (let i = 0; i < projectionMonths; i++) {
    monthDates.push(new Date(now.getFullYear(), now.getMonth() + i, 1));
  }

  const startYear = now.getFullYear();
  const derivedPoolByYear = poolByYearOf(
    paycheckData,
    maxMonthlyFunding,
    budgetMonthlyTotal,
    { startYear, projectionYears },
  );
  const goalProjections = goalProjectionsOf(
    data,
    derivedPoolByYear,
    now,
    projectionMonths,
  );

  const totalMonthlyAllocation = goalProjections.reduce(
    (s, g) => s + g.monthlyAllocation,
    0,
  );

  const basePool = maxMonthlyFunding ?? totalMonthlyAllocation;
  const monthlyPools = monthDates.map(
    (d) => derivedPoolByYear.get(d.getFullYear()) ?? basePool,
  );

  // A fund in the chart opens its card (Manage tab) — the same link any
  // other page uses for a goal.
  const handleFundClick = (fundName: string) => {
    const gp = goalProjections.find((g) => g.name === fundName);
    if (gp) router.push(focusHref({ topic: "savingsGoal", goalId: gp.goalId }));
  };

  // Stable wrappers for goal update callbacks (from FundManagementSection via ref)
  const onGoalUpdate = (goalId: number, field: string, value: string) => {
    fundCallbacksRef.current?.onGoalUpdate(goalId, field, value);
  };
  const onGoalUpdateMulti = (
    goalId: number,
    fields: Record<string, string | null>,
  ) => {
    fundCallbacksRef.current?.onGoalUpdateMulti(goalId, fields);
  };

  const budgetLabel = budgetData?.columnLabels?.[budgetColumn]; // columnLabels is stored jsonb, typed by $type only: kept guarded.
  const profileName =
    activeContributionProfileId != null
      ? (contributionProfilesList?.find(
          (p) => p.id === activeContributionProfileId,
        )?.name ?? null)
      : null;
  const pageSubtitle = !budgetLabel
    ? undefined
    : profileName
      ? `Budget: ${budgetLabel} | Profile: ${profileName}`
      : `Budget: ${budgetLabel} | Profile: Live`;

  return (
    <div className="space-y-6">
      <PageHeader title="Savings" subtitle={pageSubtitle}></PageHeader>

      <StoredDataNotes notes={paycheckData?.unknownTypeNotes ?? []} />
      <WarningBox warnings={savings.warnings} />

      {/* ── At a Glance ── */}
      <CardBoundary title="Overview">
        <section className="space-y-4">
          <h2 className="text-primary text-base font-semibold">Overview</h2>
          <SummaryCards
            savings={savings}
            efund={efund}
            goalProjections={goalProjections}
          />

          {goalProjections.length > 0 && (
            <UpcomingGoals
              goalProjections={goalProjections}
              savingsGoals={savings.goals}
              plannedTransactions={plannedTransactions}
              monthDates={monthDates}
              onUpdateTx={updateTxFn}
              updateTxPending={updateTxPending}
            />
          )}
        </section>
      </CardBoundary>

      {/* ── Master tabs ── */}
      <Tabs
        look="underline-lg"
        id="savings-master"
        value={masterTab}
        onChange={setMasterTab}
        tabs={[
          { value: "plan", label: "Goals" },
          { value: "manage", label: "Manage" },
        ]}
      />

      {/* ── Plan tab ── */}
      {masterTab === "plan" && (
        <CardBoundary title="Goals">
          <section
            {...tabPanelProps("savings-master", "plan")}
            className="bg-surface-primary border-default space-y-4 rounded-lg border p-4 sm:p-5"
          >
            {/* Controls row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {goalProjections.length > 0 && (
                <div className="border-subtle flex overflow-hidden rounded border text-xs">
                  <button
                    onClick={() => setProjectionView("table")}
                    className={`px-2.5 py-1 transition-colors ${
                      projectionView === "table"
                        ? "bg-surface-elevated text-primary"
                        : "text-muted hover:text-primary"
                    }`}
                  >
                    Table
                  </button>
                  <button
                    onClick={() => setProjectionView("chart")}
                    className={`px-2.5 py-1 transition-colors ${
                      projectionView === "chart"
                        ? "bg-surface-elevated text-primary"
                        : "text-muted hover:text-primary"
                    }`}
                  >
                    Chart
                  </button>
                </div>
              )}
              <BudgetCapacityBar
                pool={pool}
                totalMonthlyAllocation={totalMonthlyAllocation}
                projectionYears={projectionYears}
                setProjectionYears={setProjectionYears}
                budgetNote={budgetNote}
              />
            </div>

            {/* Impact bar */}
            {goalProjections.length > 0 && (
              <ProjectionImpactBar
                goalProjections={goalProjections}
                monthDates={monthDates}
                hiddenGoalIds={hiddenGoalIds}
                onToggle={handleToggleGoalColumn}
              />
            )}

            {/* Projection output */}
            {goalProjections.length > 0 && projectionView === "table" && (
              <SavingsTrajectoryTable
                goalProjections={goalProjections}
                monthDates={monthDates}
                hiddenGoalIds={hiddenGoalIds}
              />
            )}
            {goalProjections.length > 0 && projectionView === "chart" && (
              <SavingsTrajectoryChart
                goalProjections={goalProjections.filter(
                  (gp) => !hiddenGoalIds.has(gp.goalId),
                )}
                monthDates={monthDates}
                onFundClick={handleFundClick}
              />
            )}

            {/* Edit tabs */}
            {goalProjections.length > 0 && (
              <div className="border-subtle/60 space-y-4 border-t pt-4">
                <div className="flex items-center border-b">
                  <Tabs
                    look="underline-sm"
                    value={editTab}
                    onChange={setEditTab}
                    tabs={[
                      { value: "allocations", label: "Allocations" },
                      { value: "transactions", label: "Transactions" },
                      { value: "extraPaychecks", label: "Paychecks & Growth" },
                    ]}
                  />
                  {editTab === "allocations" && (
                    <div className="ml-auto pr-2">
                      <EditLockToggle
                        locked={savingsAllocationsLocked}
                        onToggle={toggleSavingsAllocationsLocked}
                        disabled={!canEdit}
                      />
                    </div>
                  )}
                </div>

                {editTab === "allocations" && (
                  <div className="space-y-3">
                    {canEdit &&
                      (apiBalancesData?.service ||
                        rawGoals.some((g) => g.allocationPercent != null)) && (
                        <div className="flex justify-end gap-2">
                          {rawGoals.some(
                            (g) => g.allocationPercent != null,
                          ) && (
                            <>
                              <button
                                onClick={() =>
                                  apiSync.buildLockInAllPreview(
                                    rawGoals,
                                    pool,
                                    undefined,
                                    activeProfileId ?? undefined,
                                    recalcIncomeParams,
                                  )
                                }
                                disabled={
                                  apiSync.lockInAllocationPercent.isPending
                                }
                                className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors disabled:opacity-50"
                                title="Keep every percentage-based goal's dollar amount as-is; just update its % to reflect current income"
                              >
                                {apiSync.lockInAllocationPercent.isPending
                                  ? "Updating..."
                                  : "Update % (dollar unchanged)"}
                              </button>
                              <button
                                onClick={() =>
                                  apiSync.buildRecalculateAllPreview(
                                    rawGoals,
                                    pool,
                                    undefined,
                                    activeProfileId ?? undefined,
                                    recalcIncomeParams,
                                  )
                                }
                                disabled={
                                  apiSync.recalculateAllocation.isPending
                                }
                                className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors disabled:opacity-50"
                                title="Preview and recompute every percentage-based goal's dollar amount from current income"
                              >
                                {apiSync.recalculateAllocation.isPending
                                  ? "Pulling in pay..."
                                  : "Pull In New Pay →"}
                              </button>
                            </>
                          )}
                          {apiBalancesData?.service && (
                            <button
                              onClick={() =>
                                apiSync.buildPushAllPreview(
                                  rawGoals,
                                  apiBalanceMap,
                                  efund?.targetAmount ?? undefined,
                                  pool,
                                )
                              }
                              disabled={apiSync.pushToApiPending}
                              className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors disabled:opacity-50"
                              title="Push monthly allocation amounts as budget API goal targets"
                            >
                              {apiSync.pushToApiPending
                                ? "Pushing..."
                                : "Push Monthly Targets →"}
                            </button>
                          )}
                        </div>
                      )}
                    <AllocationEditorSection
                      goalProjections={goalProjections}
                      monthDates={monthDates}
                      totalMonthlyAllocation={totalMonthlyAllocation}
                      pool={pool}
                      monthlyPools={monthlyPools}
                      canEdit={canEdit && !savingsAllocationsLocked}
                      onGoalUpdate={onGoalUpdate}
                      onGoalUpdateMulti={onGoalUpdateMulti}
                      editingMonth={editingMonth}
                      setEditingMonth={setEditingMonth}
                      hiddenGoalIds={hiddenGoalIds}
                      ruleMonthKeys={
                        new Set(
                          allocationOverrides
                            .filter((o) => o.source === "rule")
                            .map((o) => o.monthDate.slice(0, 7)),
                        )
                      }
                    />
                  </div>
                )}

                {editTab === "transactions" && (
                  <AllTransactionsTab
                    plannedTransactions={plannedTransactions}
                    goalProjections={goalProjections}
                    canEdit={canEdit}
                    projectionEndDate={monthDates[monthDates.length - 1]}
                    hiddenGoalIds={hiddenGoalIds}
                  />
                )}

                {editTab === "extraPaychecks" && (
                  <div ref={extraPaychecksRef} className="space-y-4">
                    {/* Pool Growth — full-width compact bar */}
                    <div className="border-subtle/40 flex items-center gap-6 rounded-lg border px-4 py-3">
                      <div>
                        <h3 className="text-primary text-sm font-semibold">
                          Pool Growth
                        </h3>
                        <p className="text-faint mt-0.5 text-xs">
                          Derived from raise rates &middot; flat budget assumed
                        </p>
                      </div>
                      {renderPoolGrowthLine(
                        derivedPoolByYear,
                        maxMonthlyFunding,
                        projectionYears,
                        startYear,
                      )}
                    </div>

                    {/* Extra paycheck rules, one column per earner. The
                        Savings/Budget toggle is also on Salary Profiles; the
                        goal splits, growth and month overrides live here. */}
                    <ExtraPaycheckRulesEditor
                      goals={rawGoals
                        .filter((g) => g.isActive && !g.parentGoalId)
                        .map((g) => ({ id: g.id, name: g.name }))}
                      monthDates={monthDates}
                      layout="columns"
                    />
                  </div>
                )}
              </div>
            )}
          </section>
        </CardBoundary>
      )}

      {/* ── Manage tab ── */}
      {masterTab === "manage" && (
        <CardBoundary title="Manage">
          <section
            {...tabPanelProps("savings-master", "manage")}
            className="bg-surface-primary border-default space-y-3 rounded-lg border p-4 sm:p-5"
          >
            {canEdit && showNewFund && (
              <NewFundFormCard
                newFund={newFund}
                setNewFund={setNewFund}
                onSubmit={() => createFund(rawGoals.length)}
                onCancel={() => setShowNewFund(false)}
                isPending={createGoal.isPending}
                availableParents={rawGoals
                  .filter(canHoldGoals)
                  .map((g) => ({ id: g.id, name: g.name }))}
              />
            )}
            <FundManagementSection
              activeProfileId={activeProfileId}
              rawGoals={rawGoals}
              goalProjections={goalProjections}
              savings={savings}
              plannedTransactions={plannedTransactions}
              allocationOverrides={allocationOverrides}
              monthDates={monthDates}
              pool={pool}
              goalById={goalById}
              childGoalsByParent={childGoalsByParent}
              apiBalanceMap={apiBalanceMap}
              apiServiceName={apiBalancesData?.service}
              canEdit={canEdit}
              fundingLocked={savingsAllocationsLocked}
              onEditMonth={setEditingMonth}
              onDeleteOverride={apiSync.onDeleteOverride}
              efund={efund}
              budgetTierLabels={budgetTierLabels}
              efundTierIndex={efundTierIndex}
              onEfundTierChange={setEfundBudgetColumn}
              reimbursementsData={reimbursementsData}
              onLinkToApi={apiSync.onLinkToApi}
              onUnlinkFromApi={apiSync.onUnlinkFromApi}
              onConvertToBudgetItem={apiSync.onConvertToBudgetItem}
              onPushPreview={apiSync.onPushPreview}
              recalculateAllocation={apiSync.recalculateAllocation}
              lockInAllocationPercent={apiSync.lockInAllocationPercent}
              recalcProfileId={activeProfileId}
              recalcIncomeParams={recalcIncomeParams}
              callbacksRef={fundCallbacksRef}
              showNewFund={showNewFund}
              setShowNewFund={setShowNewFund}
              newFund={newFund}
              setNewFund={setNewFund}
              createGoalMutate={(params, options) =>
                createGoal.mutate(params, options)
              }
              createGoalPending={createGoal.isPending}
            />
          </section>
        </CardBoundary>
      )}

      {/* ── API Sync Modals ── */}
      <ApiSyncSection
        rawGoals={rawGoals}
        apiBalanceMap={apiBalanceMap}
        apiBalancesData={apiBalancesData}
        apiCategoriesData={apiCategoriesData}
        canEdit={canEdit}
        linkingGoalId={apiSync.linkingGoalId}
        setLinkingGoalId={apiSync.setLinkingGoalId}
        pushPreviewItems={apiSync.pushPreviewItems}
        setPushPreviewItems={apiSync.setPushPreviewItems}
        pendingPushGoalId={apiSync.pendingPushGoalId}
        setPendingPushGoalId={apiSync.setPendingPushGoalId}
        pushMutation={apiSync.pushToApi}
        recalcPreviewItems={apiSync.recalcPreviewItems}
        setRecalcPreviewItems={apiSync.setRecalcPreviewItems}
        pendingRecalcGoalId={apiSync.pendingRecalcGoalId}
        setPendingRecalcGoalId={apiSync.setPendingRecalcGoalId}
        pendingRecalcProfileId={apiSync.pendingRecalcProfileId}
        setPendingRecalcProfileId={apiSync.setPendingRecalcProfileId}
        pendingRecalcIncome={apiSync.pendingRecalcIncome}
        setPendingRecalcIncome={apiSync.setPendingRecalcIncome}
        recalculateMutation={apiSync.recalculateAllocation}
        lockInPreviewItems={apiSync.lockInPreviewItems}
        setLockInPreviewItems={apiSync.setLockInPreviewItems}
        pendingLockInGoalId={apiSync.pendingLockInGoalId}
        setPendingLockInGoalId={apiSync.setPendingLockInGoalId}
        pendingLockInProfileId={apiSync.pendingLockInProfileId}
        setPendingLockInProfileId={apiSync.setPendingLockInProfileId}
        pendingLockInIncome={apiSync.pendingLockInIncome}
        setPendingLockInIncome={apiSync.setPendingLockInIncome}
        lockInMutation={apiSync.lockInAllocationPercent}
      />
    </div>
  );
}
