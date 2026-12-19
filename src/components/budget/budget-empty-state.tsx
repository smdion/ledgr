"use client";

/**
 * No budget profile to show (the Budget page, and Profiles → Savings): the
 * profile list itself, so a profile is created or activated here.
 */

import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { noActiveBudgetProfileNote } from "@/lib/config/display-labels";
import { canTakeStep, useUser } from "@/lib/context/user-context";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import { BudgetProfileList } from "./budget-profile-list";

export function BudgetEmptyState({
  onSelectProfile,
}: {
  onSelectProfile: (profileId: number) => void;
}) {
  const canTake = canTakeStep(useUser());
  const list = useBudgetProfilesList();

  if (queryPending(list)) {
    return (
      <QueryBoundary
        query={list}
        what="budget profiles"
        fallback={<Skeleton className="h-8 w-1/4" />}
      />
    );
  }
  const profiles = list.data ?? [];

  return (
    <div className="max-w-xs space-y-3">
      <p className="text-muted">
        {noActiveBudgetProfileNote(profiles.length, canTake)}
      </p>
      <BudgetProfileList
        profiles={profiles}
        displayProfileId={null}
        apiService={null}
        apiLink={undefined}
        onSelectProfile={onSelectProfile}
      />
    </div>
  );
}
