/**
 * useViewedBudget: the budget profile on view, the active pay profiles and the
 * summary they make.
 */

import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";

export function useViewedBudget(activeColumn: number) {
  const { data: allProfiles } = useBudgetProfilesList();
  const activeProfileId = allProfiles?.find((p) => p.isActive)?.id ?? null;
  const [viewingProfileId, setViewingProfileId] = useState<number | null>(null);
  // One resolution, shared by the Budget and Savings tabs.
  const { profileId: displayProfileId } = useEffectiveProfileId("budget", {
    validIds: allProfiles?.map((p) => p.id),
    localSelection: viewingProfileId,
    activeProfileId,
  });

  const [activeContributionProfileId] = useActiveContributionProfile();
  const [activeSalaryProfileIdSetting] = useActiveSalaryProfile();
  // The active ids, sent explicitly (null while loading = none), shared by
  // the summary query and the edit batch so they resolve alike.
  const paySelection = useMemo(
    () => ({
      contribution: activeContributionProfileId,
      salary: activeSalaryProfileIdSetting,
    }),
    [activeContributionProfileId, activeSalaryProfileIdSetting],
  );
  const summary = trpc.budget.computeActiveSummary.useQuery({
    selectedColumn: activeColumn,
    selection: paySelection,
    ...(displayProfileId != null ? { profileId: displayProfileId } : {}),
  });
  return {
    allProfiles,
    activeProfileId,
    setViewingProfileId,
    displayProfileId,
    activeContributionProfileId,
    activeSalaryProfileIdSetting,
    paySelection,
    summary,
  };
}
