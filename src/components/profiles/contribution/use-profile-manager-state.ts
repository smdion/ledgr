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
  // What the switch warning reads: every profile's entries, and the saved setting naming the
  // active one. No switch is offered before both are in.
  const compareQuery = trpc.contributionProfile.getComparisonData.useQuery();
  const { data: compareData } = compareQuery;
  const settingsQuery = trpc.settings.appSettings.list.useQuery(undefined, {
    staleTime: 60_000,
  });
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(
    null,
  );
  const [creatingNew, setCreatingNew] = useState(false);
  const [viewMode, setViewMode] = useState<"profiles" | "compare">("profiles");
  const [addingAccount, setAddingAccount] = useState(false);

  const invalidateProfileDeps = () => {
    utils.contributionProfile.invalidate();
    utils.contribution.invalidate();
    utils.paycheck.invalidate();
    utils.projection.invalidate();
    utils.settings.invalidate();
  };

  const createContributionAccount =
    trpc.contribution.accounts.create.useMutation({
      onSuccess: () => {
        invalidateProfileDeps();
        setAddingAccount(false);
      },
    });
  const updateContributionAccount =
    trpc.contribution.accounts.update.useMutation({
      onSuccess: () => {
        invalidateProfileDeps();
        setAddingAccount(false);
      },
    });

  const deleteMutation = trpc.contributionProfile.delete.useMutation({
    onSuccess: () => {
      invalidateProfileDeps();
      if (selectedProfileId) setSelectedProfileId(null);
    },
  });
  const renameMutation = trpc.contributionProfile.update.useMutation({
    onSuccess: invalidateProfileDeps,
  });
  const duplicateMutation = trpc.contributionProfile.duplicate.useMutation({
    onSuccess: (created) => {
      invalidateProfileDeps();
      setSelectedProfileId(created.id);
    },
  });
  const { duplicate } = useDuplicateProfile(duplicateMutation);

  // Local selection, else the active profile (a gone row reads as none:
  // useActiveContributionProfile, and nothing writes another id).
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
    settingsQuery,
    setSelectedProfileId,
    creatingNew,
    setCreatingNew,
    viewMode,
    setViewMode,
    addingAccount,
    setAddingAccount,
    invalidateProfileDeps,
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
