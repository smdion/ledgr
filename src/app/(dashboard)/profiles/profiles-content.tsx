"use client";

/**
 * Profiles page (client): the Salary, Contribution, Savings and Retirement
 * profile managers, What-If and Plans, one tab at a time (?tab=).
 */

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ComparePlans } from "@/components/plans/compare-plans";
import { PROFILE_TABS, type ProfileTabKey } from "@/lib/config/profile-tabs";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { trpc } from "@/lib/trpc";
import { useUser, hasPermission, isAdmin } from "@/lib/context/user-context";
import { PageHeader } from "@/components/ui/page-header";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { BudgetEmptyState } from "@/components/budget/budget-empty-state";
import { ContributionProfileManager } from "@/components/profiles/contribution/contribution-profile-manager";
import { SalaryProfileManager } from "@/components/profiles/salary/salary-profile-manager";
import { SavingsAllocationPanel } from "@/components/profiles/savings/savings-allocation-panel";
import { EDIT_LOCK_KEYS, useEditLock } from "@/components/ui/edit-lock-toggle";
import { useBudgetProfileMutations } from "@/components/budget/use-budget-profile-mutations";
import { CardBoundary } from "@/components/dashboard/utils";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { WhatIfTab } from "@/components/profiles/what-if/what-if-tab";
import { RetirementProfileTab } from "@/components/profiles/retirement/retirement-profile-tab";
import { RetirementProfileManager } from "@/components/profiles/retirement/retirement-profile-manager";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { weightedYear } from "@/lib/pure/budget/weighted-year";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { useBudgetDerivedData } from "../budget/use-budget-derived-data";
import { useViewedBudget } from "../budget/use-viewed-budget";
import { ProfileTabBar } from "./profile-tab-bar";

export function ProfilesContent() {
  const user = useUser();
  const [activeColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  const viewed = useViewedBudget(activeColumn);
  const { allProfiles, displayProfileId, setViewingProfileId, summary } =
    viewed;
  const livePool = useLivePool(viewed, activeColumn);
  // Loaded with the page, so the Savings tab's table opens filled in.
  trpc.savings.goalProfileAllocations.list.useQuery(
    { profileId: displayProfileId! },
    { enabled: displayProfileId != null },
  );
  const { setActiveProfile } = useBudgetProfileMutations();
  const [locked, toggleLock] = useEditLock(EDIT_LOCK_KEYS.profileEditLocked);

  // The tab follows the URL (?tab=), for links and Back.
  const urlTab = useSearchParams().get("tab");
  const activeTab: ProfileTabKey =
    PROFILE_TABS.find((t) => t.key === urlTab)?.key ?? "salary";

  // Retirement tab's "view without activating" pick, shared by its two halves.
  const [viewingRetirementProfileId, setViewingRetirementProfileId] = useState<
    number | null
  >(null);
  // The tab needs the resolved id, as the manager highlights rows.
  const { data: retirementProfilesForResolve } =
    trpc.retirement.retirementProfiles.list.useQuery();
  const [activeRetirementProfileId] = useActiveRetirementProfile();
  const { profileId: resolvedViewingRetirementProfileId } =
    useEffectiveProfileId("retirement", {
      validIds: (retirementProfilesForResolve ?? []).map((p) => p.id),
      localSelection: viewingRetirementProfileId,
      activeProfileId: activeRetirementProfileId,
    });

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

  return (
    <div>
      <PageHeader
        title="Profiles"
        subtitle="Each profile is its own world — the header picks which one is active, and a Plan saves a set of them. Pick a profile here to edit it; Make active switches it everywhere."
      />
      <ProfileTabBar
        activeTab={activeTab}
        locked={locked}
        onToggleLock={toggleLock}
      />

      {activeTab === "salary" && (
        <CardBoundary title="Salary Profiles">
          <SalaryProfileManager
            canEdit={hasPermission(user, "contributionProfile")}
            locked={locked}
          />
        </CardBoundary>
      )}

      {activeTab === "contributions" && (
        <CardBoundary title="Contribution Profiles">
          <ContributionProfileManager
            canEdit={hasPermission(user, "contributionProfile")}
            locked={locked}
          />
        </CardBoundary>
      )}

      {activeTab === "plans" && (
        <CardBoundary title="Plans">
          <ComparePlans />
        </CardBoundary>
      )}

      {activeTab === "whatif" && (
        <CardBoundary title="What-If">
          <WhatIfTab
            canDuplicateProfile={hasPermission(user, "budget")}
            // Creating a Plan is settings.scenarios.create — scenarioProcedure,
            // a different permission from the Budget page's own gate.
            canCreatePlan={hasPermission(user, "scenario")}
            // paycheck.deductions.create / contribution.accounts.create are
            // adminProcedure — a stricter gate than either permission above.
            canManagePaycheck={isAdmin(user)}
          />
        </CardBoundary>
      )}

      {activeTab === "savings" && hasPermission(user, "savings") && (
        <CardBoundary title="Savings Profiles">
          {allProfiles?.length === 0 && (
            <BudgetEmptyState onSelectProfile={setViewingProfileId} />
          )}
          <SavingsAllocationPanel
            canEdit={hasPermission(user, "savings")}
            locked={locked}
            viewingProfileId={displayProfileId}
            onSelectProfile={setViewingProfileId}
            onActivateProfile={(id) => setActiveProfile.mutate({ id })}
            {...livePool}
          />
        </CardBoundary>
      )}

      {activeTab === "retirement" && (
        <RetirementProfileManager
          locked={locked}
          viewingProfileId={viewingRetirementProfileId}
          onViewingProfileChange={setViewingRetirementProfileId}
        >
          <RetirementProfileTab
            profileId={resolvedViewingRetirementProfileId}
            locked={locked}
          />
        </RetirementProfileManager>
      )}
    </div>
  );
}

/** The Savings tab's live pool: the viewed budget's take-home less its budgeted spending, at the
 *  active column held inside that budget's columns. */
function useLivePool(
  {
    summary,
    activeContributionProfileId,
    activeSalaryProfileIdSetting,
  }: ReturnType<typeof useViewedBudget>,
  activeColumn: number,
) {
  const {
    cols,
    columnMonths,
    isWeighted,
    payrollBreakdowns,
    allColumnResults,
  } = useBudgetDerivedData({
    data: summary.data,
    savingsGoals: undefined,
    apiActualsData: null,
    contributionProfileId: activeContributionProfileId,
    salaryProfileId: activeSalaryProfileIdSetting,
    editMode: false,
    getDraft: (_id, _column, original) => original,
    visibleCount: 0,
  });
  const column = clampBudgetColumn({ columnLabels: cols }, activeColumn);
  return {
    livePoolEstimate:
      isWeighted && columnMonths && allColumnResults
        ? weightedYear(
            allColumnResults.map(
              (r, i) =>
                (payrollBreakdowns[i]?.netMonthly ?? 0) - r.totalMonthly,
            ),
            columnMonths,
          ) / 12
        : allColumnResults?.[column] != null
          ? (payrollBreakdowns[column]?.netMonthly ?? 0) -
            allColumnResults[column]!.totalMonthly
          : null,
    livePoolColumnLabel: isWeighted ? "Blended" : cols[column],
  };
}
