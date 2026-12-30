"use client";

import { confirmWithDiff } from "@/components/ui/confirm-dialog";
import { diffContributionProfileSwap } from "@/lib/pure/contributions/contrib-profile-diff";
import { ContributionProfileCompare } from "@/components/profiles/contribution/contribution-profile-compare";
import { queryPending } from "@/components/ui/query-boundary";
import { isAdmin, useUser } from "@/lib/context/user-context";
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
  /** The tab bar's one padlock (profiles-content.tsx's useEditLock). */
  locked: boolean;
}) {
  const canAddAccount = isAdmin(useUser());
  const {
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
  } = useProfileManagerState();

  const queries = [profilesQuery, compareQuery, settingsQuery];
  if (queryPending(queries) || !compareData)
    return <ProfileTabPending query={queries} what="Contribution Profiles" />;

  if (!profiles || profiles.length === 0) return null;

  const readOnly = !canEdit || locked;
  const viewed = creatingNew
    ? undefined
    : profiles.find((p) => p.id === effectiveSelectedId);
  const canDeleteAny = profiles.length > 1;

  // Warn before a swap silently drops an account's active value.
  const handleActivate = async (id: number) => {
    const outgoing = compareData.profiles.find(
      (p) => p.id === activeContributionId,
    );
    const incoming = compareData.profiles.find((p) => p.id === id);
    if (outgoing) {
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
        onAddAccount={canAddAccount ? () => setAddingAccount(true) : undefined}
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
