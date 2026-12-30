"use client";

/**
 * Multi-profile budget page (client): queries, mutations, page context and
 * layout. State lives in useBudgetPageState, derived data in useBudgetDerivedData.
 */

import React, { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { PageHeader } from "@/components/ui/page-header";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { BudgetRetirementNote } from "@/components/budget/budget-retirement-note";
import { useIntegerViewChoice } from "@/lib/hooks/use-view-choice";
import { SK_BUDGET_NAME_COL_WIDTH } from "@/lib/constants/settings-keys";
import { BudgetEmptyState } from "@/components/budget/budget-empty-state";
import { BudgetProfileList } from "@/components/budget/budget-profile-list";
import type { ColumnResult } from "@/components/budget";
import type { CountsAsChoice } from "@/components/budget/counts-as-controls";
import { BudgetPushYnabModal } from "@/components/budget/budget-push-ynab-modal";
import { BudgetPullYnabModal } from "@/components/budget/budget-pull-ynab-modal";
import { BudgetSummaryBar } from "@/components/budget/budget-summary-bar";
import { ExtraPaycheckBudgetNote } from "@/components/budget/extra-paycheck-budget-note";
import { ProfileLockToggle } from "@/components/ui/edit-lock-toggle";
import { useBudgetProfileMutations } from "@/components/budget/use-budget-profile-mutations";
import {
  useActiveBudgetColumn,
  useBudgetColumnMutations,
} from "@/components/budget/use-budget-column-mutations";
import { useBudgetSyncMutations } from "@/components/budget/use-budget-sync-mutations";
import { useBudgetItemMutations } from "@/components/budget/use-budget-item-mutations";
import { useConvertToFund } from "@/components/budget/use-convert-to-fund";
import { CardBoundary } from "@/components/dashboard/utils";
import {
  BudgetPageContext,
  type BudgetPageContextValue,
} from "@/components/budget/budget-page-context";
import { useBudgetPageState } from "./use-budget-page-state";
import {
  useBudgetDerivedData,
  type SavingsGoalEntry,
} from "./use-budget-derived-data";
import {
  syncPreviewItems,
  useBudgetSyncPreview,
} from "./use-budget-sync-preview";
import { useViewedBudget } from "./use-viewed-budget";
import { BudgetDetailPanel } from "./budget-detail-panel";

export function BudgetContent() {
  const user = useUser();
  const canEdit = isAdmin(user);
  const [activeColumn, setActiveColumn] = useActiveBudgetColumn();
  const [nameColWidth, setNameColWidth] = useIntegerViewChoice(
    SK_BUDGET_NAME_COL_WIDTH,
    192,
  );

  // ---- Queries ----
  const {
    allProfiles,
    activeProfileId,
    setViewingProfileId,
    displayProfileId,
    activeContributionProfileId,
    activeSalaryProfileIdSetting,
    paySelection,
    summary,
  } = useViewedBudget(activeColumn);
  const { data: apiActualsData } = trpc.budget.listApiActuals.useQuery(
    displayProfileId != null ? { profileId: displayProfileId } : undefined,
  );
  // Resolved per the profile being viewed (funding is per-profile, same path
  // as the Savings page); savings.savingsGoals.list carries goal identity only.
  const { data: resolvedSavingsGoals } =
    trpc.savings.goalProfileAllocations.list.useQuery(
      { profileId: displayProfileId! },
      { enabled: displayProfileId != null },
    );
  const savingsGoals: SavingsGoalEntry[] | undefined =
    resolvedSavingsGoals?.map((g) => ({
      id: g.goalId,
      name: g.name,
      isActive: true,
      monthlyContribution: g.monthlyContribution,
      allocationPercent: g.allocationPercent,
    }));

  // ---- Mutations ----
  const { setActiveProfile } = useBudgetProfileMutations();
  const { addColumn, removeColumn, renameColumn, updateColumnMonths } =
    useBudgetColumnMutations();
  const { syncFromApi, syncToApi } = useBudgetSyncMutations();

  // selectedColumnRef lives here to break the circular dep between
  // useBudgetPageState (needs updateBatch) and useBudgetItemMutations (needs the ref).
  const selectedColumnRef = useRef(activeColumn);
  useEffect(() => {
    selectedColumnRef.current = activeColumn;
  }, [activeColumn]);

  const {
    deleteItem,
    updateItemEssential,
    updateCategoryEssential,
    updateBatch,
    moveItem,
    reorderItem,
    reorderCategory,
    updateItemsCountsAs,
    createItem,
    convertToGoal,
  } = useBudgetItemMutations({ selectedColumnRef });
  const convertToFund = useConvertToFund(convertToGoal);

  // ---- Local UI state ----
  const syncPreview = useBudgetSyncPreview();
  const previewPlan = syncPreview.open?.plan ?? null;
  const previewItems = previewPlan && syncPreviewItems(previewPlan);
  const [showModeManager, setShowModeManager] = useState(false);
  const [addingItemToCategory, setAddingItemToCategory] = useState<
    string | null
  >(null);

  // ---- Extracted hooks (all before early returns) ----
  const {
    editMode,
    setEditMode,
    editDrafts,
    getDraft,
    setDraft,
    toggleEditMode,
    sentinelRef,
    visibleCount,
    effectiveNameColWidth,
    onResizeStart,
  } = useBudgetPageState({
    data: summary.data,
    nameColWidth,
    setNameColWidth,
    updateBatch,
    paySelection,
  });

  const {
    profile,
    cols,
    columnMonths,
    isWeighted,
    payNotes,
    payroll,
    matchContribution,
    allColumnResults,
    categoryMap,
    categoryNames,
    visibleCategories,
    hasMoreCategories,
    getCatTotals,
    sinkingFunds,
    apiActualsMap,
  } = useBudgetDerivedData({
    data: summary.data,
    savingsGoals,
    apiActualsData,
    contributionProfileId: activeContributionProfileId,
    salaryProfileId: activeSalaryProfileIdSetting,
    editMode,
    getDraft,
    visibleCount,
  });

  // ---- API actuals display values ----
  const showApiColumn = false;
  const apiService = apiActualsData?.service ?? null;
  const apiSyncedProfile = apiActualsData?.syncedProfile ?? null;
  const apiLinkedColumnIndex = apiActualsData?.linkedColumnIndex ?? null;

  // ---- Page context (before early returns per rules-of-hooks) ----
  const pageCtxValue = useMemo<BudgetPageContextValue>(
    () => ({
      profileId: profile?.id ?? null,
      cols,
      activeColumn,
      apiService,
      apiSyncedProfile,
      apiLinkedColumnIndex,
      showApiColumn,
      canEdit,
      editMode,
      setEditMode,
    }),
    [
      profile?.id,
      cols,
      activeColumn,
      apiService,
      apiSyncedProfile,
      apiLinkedColumnIndex,
      showApiColumn,
      canEdit,
      editMode,
      setEditMode,
    ],
  );

  // ---- Loading / error / empty states ----
  if (queryPending(summary)) {
    return (
      <QueryBoundary
        query={summary}
        what="budget"
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/4" />
            <SkeletonChart height={256} />
          </div>
        }
      />
    );
  }
  if (!summary.data?.result) {
    return (
      <div>
        <PageHeader title="Budget" />
        <BudgetEmptyState onSelectProfile={setViewingProfileId} />
      </div>
    );
  }

  const activeProfile = allProfiles?.find((p) => p.isActive) ?? null;
  const isViewingNonActive =
    displayProfileId != null && displayProfileId !== activeProfileId;
  const pick = canEdit && !isViewingNonActive ? setActiveColumn : undefined;
  const rowHandlers = {
    getDraft,
    setDraft,
    onToggleItemEssential: (id: number, isEssential: boolean) =>
      updateItemEssential.mutate({ id, isEssential }),
    onToggleCategoryEssential: (category: string, isEssential: boolean) =>
      updateCategoryEssential.mutate({
        category,
        isEssential,
        ...(displayProfileId != null ? { profileId: displayProfileId } : {}),
      }),
    onMoveItem: (id: number, newCategory: string) =>
      moveItem.mutate({ id, newCategory }),
    onReorderItem: (id: number, direction: "up" | "down") =>
      reorderItem.mutate({ id, direction }),
    onReorderCategory: (category: string, direction: "up" | "down") =>
      reorderCategory.mutate({
        category,
        direction,
        ...(displayProfileId != null ? { profileId: displayProfileId } : {}),
      }),
    onSetCountsAs: (items: CountsAsChoice[]) =>
      updateItemsCountsAs.mutate({ items }),
    onDeleteItem: (id: number) => deleteItem.mutate({ id }),
    onConvertToGoal: canEdit ? convertToFund : undefined,
    onAddItem: (category: string, subcategory: string, isEssential: boolean) =>
      createItem.mutate({
        category,
        subcategory,
        isEssential,
        ...(displayProfileId != null ? { profileId: displayProfileId } : {}),
      }),
    addItemPending: createItem.isPending,
    addItemError: createItem.error,
    matchContribution: (sub: string, colIndex?: number) =>
      matchContribution(sub, colIndex),
    addingItemToCategory,
    onSetAddingItemToCategory: setAddingItemToCategory,
  };

  return (
    <BudgetPageContext.Provider value={pageCtxValue}>
      <div>
        <PageHeader
          title="Budget"
          subtitle={
            <>
              Spends the take-home pay your Salary and Contribution profiles
              produce; Savings allocates what&rsquo;s left.{" "}
              <Link
                href="/profiles"
                className="text-blue-600 hover:underline dark:text-blue-400"
              >
                Salary, Contribution, Savings and Retirement profiles
              </Link>{" "}
              have their own page.
            </>
          }
        >
          <ProfileLockToggle
            locked={!editMode}
            onToggle={toggleEditMode}
            disabled={!canEdit || updateBatch.isPending}
          />
        </PageHeader>
        <ViewNote text={VIEW_NOTES.monthly} />
        <StoredDataNotes notes={payNotes} />
        <BudgetRetirementNote />

        <CardBoundary title="Budget Profiles">
          <BudgetSummaryBar
            profileDisplay={{
              profileName: profile?.name ?? null,
              activeProfileName: activeProfile?.name ?? null,
              isViewingNonActive,
              onActivate:
                profile?.id != null
                  ? () => setActiveProfile.mutate({ id: profile.id! })
                  : undefined,
            }}
            columnDisplay={{
              isWeighted,
              columnMonths,
              allColumnResults: allColumnResults as ColumnResult[] | null,
              payroll,
              sinkingFunds,
            }}
            syncErrors={{
              saveError: updateBatch.error,
              pullError: syncFromApi.error,
              pushError: syncToApi.error,
            }}
            syncActions={{
              isPulling: syncFromApi.isPending,
              isPushing: syncToApi.isPending,
              onPullFromApi: () => syncPreview.show("pull"),
              onOpenPushPreview: () => syncPreview.show("push"),
            }}
            unsavedCount={editDrafts.size}
            onToggleModeManager={() => setShowModeManager(!showModeManager)}
            isSavingBatch={updateBatch.isPending}
          />

          <ExtraPaycheckBudgetNote />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_1fr]">
            <BudgetProfileList
              profiles={allProfiles ?? []}
              displayProfileId={displayProfileId}
              apiService={apiService}
              apiLink={apiActualsData}
              onSelectProfile={setViewingProfileId}
            />

            <BudgetDetailPanel
              showModeManager={showModeManager}
              isWeighted={isWeighted}
              allColumnResults={allColumnResults as ColumnResult[] | null}
              setActiveColumn={pick}
              payroll={payroll}
              columnMonths={columnMonths}
              sinkingFunds={sinkingFunds}
              profile={profile}
              columnMutations={{
                renameColumn,
                removeColumn,
                addColumn,
                updateColumnMonths,
              }}
              layout={{ effectiveNameColWidth, onResizeStart, sentinelRef }}
              visibleCategories={visibleCategories}
              hasMoreCategories={hasMoreCategories}
              categoryNames={categoryNames}
              getCatTotals={getCatTotals}
              apiActualsMap={apiActualsMap}
              rowHandlers={rowHandlers}
              isSavingCountsAs={updateItemsCountsAs.isPending}
              categoryMap={categoryMap}
              createItem={createItem}
            />
          </div>
        </CardBoundary>

        {syncPreview.open?.direction === "push" && (
          <BudgetPushYnabModal
            items={previewItems}
            activeColumnLabel={previewPlan?.columnLabel ?? null}
            apiService={apiService}
            isPending={syncToApi.isPending}
            onConfirm={() =>
              syncToApi.mutate(undefined, { onSettled: syncPreview.close })
            }
            onCancel={syncPreview.close}
          />
        )}

        {syncPreview.open?.direction === "pull" && (
          <BudgetPullYnabModal
            items={previewItems}
            activeColumnLabel={previewPlan?.columnLabel ?? null}
            apiService={apiService}
            isPending={syncFromApi.isPending}
            onConfirm={() =>
              syncFromApi.mutate(undefined, { onSettled: syncPreview.close })
            }
            onCancel={syncPreview.close}
          />
        )}
      </div>
    </BudgetPageContext.Provider>
  );
}
