import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { usePlanNamesUsing } from "@/lib/hooks/use-plans";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useDuplicateProfile } from "@/components/budget/use-duplicate-profile";

export function useProfileManagerState() {
  const utils = trpc.useUtils();
  const planNamesUsing = usePlanNamesUsing();
  const [activeContributionId, setActiveContributionId] =
    useActiveContributionProfile();
  const profilesQuery = trpc.contributionProfile.list.useQuery();
  const { data: profiles } = profilesQuery;
  // What the switch warning reads: every profile's entries, and the list's active one. No switch
  // is offered before both are in.
  const compareQuery = trpc.contributionProfile.getComparisonData.useQuery();
  const { data: compareData } = compareQuery;
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(
    null,
  );
  const [creatingNew, setCreatingNew] = useState(false);
  const [viewMode, setViewMode] = useState<"profiles" | "compare">("profiles");
  const [addingAccount, setAddingAccount] = useState(false);

  // Most queries read the contributions without naming a profile, so each may be stale.
  const refreshAll = () => void utils.invalidate();

  const createContributionAccount =
    trpc.contribution.accounts.create.useMutation({
      onSuccess: () => {
        refreshAll();
        setAddingAccount(false);
      },
    });
  const updateContributionAccount =
    trpc.contribution.accounts.update.useMutation({
      onSuccess: () => {
        refreshAll();
        setAddingAccount(false);
      },
    });

  const deleteMutation = trpc.contributionProfile.delete.useMutation({
    onSuccess: () => {
      refreshAll();
      if (selectedProfileId) setSelectedProfileId(null);
    },
  });
  const renameMutation = trpc.contributionProfile.update.useMutation({
    onSuccess: refreshAll,
  });
  const duplicateMutation = trpc.contributionProfile.duplicate.useMutation({
    onSuccess: (created) => {
      refreshAll();
      setSelectedProfileId(created.id);
    },
  });
  const { duplicate } = useDuplicateProfile(duplicateMutation);

  // Local selection, else the active profile.
  const { profileId: effectiveSelectedId, source: effectiveSelectedSource } =
    useEffectiveProfileId("contribution", {
      validIds: profiles?.map((p) => p.id),
      localSelection: selectedProfileId,
      activeProfileId: activeContributionId,
    });
  const activeProfileName = profiles?.find(
    (p) => p.id === activeContributionId,
  )?.name;
  const isViewingNonActive =
    effectiveSelectedSource === "user-selection" &&
    effectiveSelectedId !== activeContributionId;

  return {
    planNamesUsing,
    activeContributionId,
    setActiveContributionId,
    profiles,
    profilesQuery,
    compareData,
    compareQuery,
    setSelectedProfileId,
    creatingNew,
    setCreatingNew,
    viewMode,
    setViewMode,
    addingAccount,
    setAddingAccount,
    refreshAll,
    createContributionAccount,
    updateContributionAccount,
    deleteMutation,
    renameMutation,
    duplicate,
    effectiveSelectedId,
    activeProfileName,
    isViewingNonActive,
  };
}
