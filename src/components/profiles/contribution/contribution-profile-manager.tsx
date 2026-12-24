"use client";

import { confirmWithDiff } from "@/components/ui/confirm-dialog";
import { diffContributionProfileSwap } from "@/lib/pure/contributions/contrib-profile-diff";
import { ContributionProfileCompare } from "@/components/profiles/contribution/contribution-profile-compare";
import { queryPending } from "@/components/ui/query-boundary";
import { ProfileTabLayout, ProfileTabPending } from "../profile-tab-layout";
import {
  AddContributionAccountPanel,
  ProfileBarFigures,
  ProfileDetailSlot,
  ProfileList,
  ProfileManagerTabs,
} from "./profile-manager-parts";
import { useProfileManagerState } from "./use-profile-manager-state";

export function ContributionProfileManager({
  canEdit,
  locked,
}: {
  canEdit: boolean;
  /** Owned by profiles-content.tsx's single tab-bar padlock — see its
   *  useEditLock(EDIT_LOCK_KEYS.profileEditLocked) call. */
  locked: boolean;
}) {
  const {
    planNamesUsing,
    activeContributionId,
    setActiveContributionId,
    profiles,
    profilesQuery,
    compareData,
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
  } = useProfileManagerState();

  if (queryPending(profilesQuery))
    return (
      <ProfileTabPending query={profilesQuery} what="Contribution Profiles" />
    );

  if (!profiles || profiles.length === 0) return null;

  const readOnly = !canEdit || locked;
  const viewed = creatingNew
    ? undefined
    : profiles.find((p) => p.id === effectiveSelectedId);
  const canDeleteAny = profiles.length > 1;

  // Warn before a swap silently drops an account's active value —
  // compare against the active profile.
  const handleActivate = async (id: number) => {
    const outgoing = compareData?.profiles.find(
      (p) => p.id === effectiveSelectedId,
    );
    const incoming = compareData?.profiles.find((p) => p.id === id);
    if (compareData && outgoing) {
      const lines = diffContributionProfileSwap(
        outgoing.accountActiveFields,
        incoming?.accountActiveFields ?? {},
        compareData.accounts,
      );
      if (lines.length > 0) {
        const ok = await confirmWithDiff(
          `Switching to "${incoming?.name ?? "this profile"}" will change:`,
          lines,
        );
        if (!ok) return;
      }
    }
    setActiveContributionId(id);
  };

  return (
    <div>
      <ProfileManagerTabs
        viewMode={viewMode}
        setViewMode={setViewMode}
        canEdit={canEdit}
        setAddingAccount={setAddingAccount}
      />

      <AddContributionAccountPanel
        addingAccount={addingAccount}
        setAddingAccount={setAddingAccount}
        updateContributionAccount={updateContributionAccount}
        createContributionAccount={createContributionAccount}
      />

      {viewMode === "compare" && <ContributionProfileCompare />}

      {viewMode === "profiles" && (
        <ProfileTabLayout
          profileName={viewed?.name}
          description={readOnly ? viewed?.description : undefined}
          activeProfileName={activeProfileName}
          isViewingNonActive={isViewingNonActive}
          onActivate={
            canEdit && viewed ? () => handleActivate(viewed.id) : undefined
          }
          figures={
            viewed && (
              <ProfileBarFigures
                summary={viewed.summary}
                isViewingNonActive={isViewingNonActive}
              />
            )
          }
          help="Contributions and employer match for the profile shown below. Salary and bonus come from the Salary Profile, not this one."
          list={
            <ProfileList
              canEdit={canEdit}
              setSelectedProfileId={setSelectedProfileId}
              setCreatingNew={setCreatingNew}
              profiles={profiles}
              creatingNew={creatingNew}
              effectiveSelectedId={effectiveSelectedId}
              activeContributionId={activeContributionId}
              renameMutation={renameMutation}
              handleActivate={handleActivate}
              canDeleteAny={canDeleteAny}
              planNamesUsing={planNamesUsing}
              deleteMutation={deleteMutation}
              duplicate={duplicate}
            />
          }
        >
          <ProfileDetailSlot
            creatingNew={creatingNew}
            setCreatingNew={setCreatingNew}
            invalidateProfileDeps={invalidateProfileDeps}
            setSelectedProfileId={setSelectedProfileId}
            effectiveSelectedId={effectiveSelectedId}
            readOnly={readOnly}
          />
        </ProfileTabLayout>
      )}
    </div>
  );
}
