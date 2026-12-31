"use client";

/** Savings goals tracking page showing progress, contributions, and projected completion dates. */

import { useRouter } from "next/navigation";
import { focusHref } from "@/lib/config/focus-topics";
import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useFocusMatch, useFocusedState } from "@/lib/hooks/use-focus";
import { CARD_TITLE } from "@/components/ui/card-title";
import { useScrollToFocus } from "@/components/ui/focus-target";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { PageHeader } from "@/components/ui/page-header";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, tabPanelProps } from "@/components/ui/tabs";
import { useSavingsProjectionYears } from "@/lib/hooks/use-savings-projection-years";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { useLocalStorageSet } from "@/app/(dashboard)/savings/use-local-storage-set";
import { SummaryCards } from "@/components/savings/summary-cards";
import { NewFundFormCard } from "@/components/savings/new-fund-form-card";
import { canHoldGoals } from "@/lib/pure/savings/emergency-fund-mark";
import { useToday } from "@/lib/hooks/use-today";
import { WarningBox } from "@/components/ui/warning-lines";
import { AllocationActions } from "./allocation-actions";
import { PaychecksAndGrowth } from "./paychecks-and-growth";
import { ProjectionViewToggle } from "./projection-view-toggle";
import {
  goalProjectionsOf,
  poolByYearOf,
} from "@/lib/pure/savings/goal-projections";
import { useNewFund } from "./use-new-fund";
import { usePoolInputs } from "@/lib/hooks/use-pool-inputs";
import { BudgetCapacityBar } from "@/components/savings/budget-capacity-bar";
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
import { buildSavingsPool } from "@/lib/pure/savings/savings-capacity";
import { monthStarts } from "@/lib/pure/savings/savings-projection";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import {
  ProfileLockToggle,
  EDIT_LOCK_KEYS,
  useEditLock,
} from "@/components/ui/edit-lock-toggle";
import { SK_EFUND_BUDGET_COLUMN } from "@/lib/constants/settings-keys";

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
  const canEdit = isAdmin(user);
  // The Budget page's four profile tabs share this lock, so locking this data
  // on one page locks it on the other.
  const [savingsAllocationsLocked, toggleSavingsAllocationsLocked] =
    useEditLock(EDIT_LOCK_KEYS.profileEditLocked);

  // ── Persisted settings ──
  const [efundBudgetColumn, setEfundBudgetColumn] = useIntegerSetting(
    SK_EFUND_BUDGET_COLUMN,
    -1,
  );
  const [projectionYears, setProjectionYears] = useSavingsProjectionYears();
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

  const {
    activeContributionProfileId,
    budgetLabel,
    paycheckData,
    budgetMonthlyTotal,
    maxMonthlyFunding,
    recalcIncomeParams,
  } = usePoolInputs();
  const { data: budgetProfilesList } = useBudgetProfilesList();

  // Pull In New Pay / Update % read the active budget profile, as the page does.
  const activeProfileId =
    budgetProfilesList?.find((p) => p.isActive)?.id ?? null;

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
  const monthDates = monthStarts(now, projectionMonths);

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

      <ViewNote text={VIEW_NOTES.monthly} />
      <StoredDataNotes notes={paycheckData?.unknownTypeNotes ?? []} />
      <WarningBox warnings={savings.warnings} />

      {/* ── At a Glance ── */}
      <CardBoundary title="Overview">
        <section className="space-y-4">
          <h2 className={CARD_TITLE}>Overview</h2>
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
      <div className="border-b">
        <Tabs
          look="underline"
          id="savings-master"
          value={masterTab}
          onChange={setMasterTab}
          tabs={[
            { value: "plan", label: "Goals" },
            { value: "manage", label: "Manage" },
          ]}
        />
      </div>

      {/* ── Plan tab ── */}
      {masterTab === "plan" && (
        <CardBoundary title="Goals">
          <section
            {...tabPanelProps("savings-master", "plan")}
            className="bg-surface-primary border-default space-y-4 rounded-lg border p-3 shadow-sm sm:p-4"
          >
            {/* Controls row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {goalProjections.length > 0 && (
                <ProjectionViewToggle
                  projectionView={projectionView}
                  setProjectionView={setProjectionView}
                />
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
                <div className="flex flex-wrap items-center border-b">
                  <Tabs
                    look="underline"
                    surface="card"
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
                      <ProfileLockToggle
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
                        <AllocationActions
                          rawGoals={rawGoals}
                          efund={efund}
                          apiBalancesData={apiBalancesData}
                          apiBalanceMap={apiBalanceMap}
                          apiSync={apiSync}
                          pool={pool}
                          activeProfileId={activeProfileId}
                          recalcIncomeParams={recalcIncomeParams}
                        />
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
                  <PaychecksAndGrowth
                    focusRef={extraPaychecksRef}
                    poolGrowth={[
                      derivedPoolByYear,
                      maxMonthlyFunding,
                      projectionYears,
                      startYear,
                    ]}
                    goals={rawGoals
                      .filter((g) => g.isActive && !g.parentGoalId)
                      .map((g) => ({ id: g.id, name: g.name }))}
                    monthDates={monthDates}
                  />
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
            className="bg-surface-primary border-default space-y-3 rounded-lg border p-3 shadow-sm sm:p-4"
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
