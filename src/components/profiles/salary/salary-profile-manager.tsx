"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";
import { confirm } from "@/components/ui/confirm-dialog";
import { queryPending } from "@/components/ui/query-boundary";
import { useDuplicateProfile } from "@/components/budget/use-duplicate-profile";
import {
  ProfileBarAmount,
  ProfileTabLayout,
  ProfileTabPending,
} from "../profile-tab-layout";
import { SalaryProfileList, SalaryProfilePane } from "./salary-profile-list";

/**
 * Salary Profiles tab: each profile is a jobId → complete entry map; a job with
 * no entry contributes $0 (no live fallback). Entries use the Paycheck page's
 * sections, editable in place when unlocked; only "create new" is a batch form.
 */
export function SalaryProfileManager({
  canEdit,
  locked,
}: {
  canEdit: boolean;
  /** Owned by profiles-content.tsx's single tab-bar padlock — see its
   *  useEditLock(EDIT_LOCK_KEYS.profileEditLocked) call. */
  locked: boolean;
}) {
  const utils = trpc.useUtils();
  const [activeSalaryId, setActiveSalaryId] = useActiveSalaryProfile();
  const profilesQuery = trpc.salaryProfile.list.useQuery();
  const { data: profiles } = profilesQuery;
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(
    null,
  );
  const [creatingNew, setCreatingNew] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const invalidateProfileDeps = () => {
    utils.salaryProfile.invalidate();
    utils.budget.invalidate();
    utils.contribution.invalidate();
    utils.paycheck.invalidate();
    utils.savings.invalidate(); // extra paychecks follow the pay
    utils.projection.invalidate();
  };

  const deleteMutation = trpc.salaryProfile.delete.useMutation({
    onSuccess: () => {
      invalidateProfileDeps();
      setSelectedProfileId(null);
      setDeleteError(null);
    },
    onError: (e) => setDeleteError(e.message),
  });

  const duplicateMutation = trpc.salaryProfile.duplicate.useMutation({
    onSuccess: (created) => {
      invalidateProfileDeps();
      setSelectedProfileId(created.id);
    },
  });
  const { duplicate } = useDuplicateProfile(duplicateMutation);

  // Rename lives on the profile list row (click-to-edit) — the single
  // rename gesture every profile manager now shares.
  const renameMutation = trpc.salaryProfile.update.useMutation({
    onSuccess: () => invalidateProfileDeps(),
  });

  // The active-profile setting may name a gone row: useActiveSalaryProfile reads
  // it as none, and nothing writes another id. There is no sentinel id to fall back to.
  const { profileId: effectiveSelectedId, source: effectiveSelectedSource } =
    useEffectiveProfileId("salary", {
      validIds: profiles?.map((p) => p.id),
      localSelection: selectedProfileId,
      activeProfileId: activeSalaryId,
    });
  const activeProfileName = profiles?.find(
    (p) => p.id === activeSalaryId,
  )?.name;
  const isViewingNonActive =
    effectiveSelectedSource === "user-selection" &&
    effectiveSelectedId !== activeSalaryId;

  if (queryPending(profilesQuery))
    return <ProfileTabPending query={profilesQuery} what="Salary Profiles" />;
  if (!profiles || profiles.length === 0) return null;

  const displayedProfile = profiles.find((p) => p.id === effectiveSelectedId);
  const canDeleteAny = profiles.length > 1;

  const handleDelete = async (id: number, name: string) => {
    const ok = await confirm(
      `Delete "${name}"? Pages previewing under it will fall back to the active Salary Profile.`,
      "Delete profile",
    );
    if (ok) deleteMutation.mutate({ id });
  };

  const readOnly = !canEdit || locked;
  const viewed = creatingNew ? undefined : displayedProfile;
  const salaryTotal = viewed?.pinnedSalaryTotal ?? 0;

  return (
    <ProfileTabLayout
      profileName={viewed?.name}
      description={readOnly ? viewed?.description : undefined}
      activeProfileName={activeProfileName}
      isViewingNonActive={isViewingNonActive}
      onActivate={
        canEdit && viewed ? () => setActiveSalaryId(viewed.id) : undefined
      }
      figures={
        salaryTotal > 0 && (
          <ProfileBarAmount label="Salary total" amount={salaryTotal} />
        )
      }
      help="Each job has a complete entry in this profile (salary, bonus % and multiplier), or it isn't in the profile and counts as $0. Ledgr never fills in pay from anywhere else. If you want a different number, use a different profile."
      list={
        <SalaryProfileList
          canDeleteAny={canDeleteAny}
          canEdit={canEdit}
          deleteError={deleteError}
          duplicate={duplicate}
          creatingNew={creatingNew}
          effectiveSelectedId={effectiveSelectedId}
          globalActiveSalaryId={activeSalaryId}
          handleActivate={setActiveSalaryId}
          handleDelete={handleDelete}
          profiles={profiles}
          renameMutation={renameMutation}
          setCreatingNew={setCreatingNew}
          setSelectedProfileId={setSelectedProfileId}
        />
      }
    >
      <SalaryProfilePane
        readOnly={readOnly}
        creatingNew={creatingNew}
        effectiveSelectedId={effectiveSelectedId}
        globalActiveSalaryId={activeSalaryId}
        invalidateProfileDeps={invalidateProfileDeps}
        setCreatingNew={setCreatingNew}
        setSelectedProfileId={setSelectedProfileId}
      />
    </ProfileTabLayout>
  );
}
