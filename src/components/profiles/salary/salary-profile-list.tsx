import { ProfileDetail } from "./salary-profile-detail";
import { ProfileCreatePanel } from "./salary-profile-create-panel";
import { ProfileEditPanel } from "./salary-profile-edit-panel";
import type { Dispatch, SetStateAction } from "react";
import type { trpc, RouterOutputs } from "@/lib/trpc";
import { FormError } from "@/components/ui/form-error";
import {
  ProfileListRow,
  ProfileSidebarHeader,
} from "@/components/profiles/profile-sidebar";

export type SalaryProfilePaneProps = {
  readOnly: boolean;
  creatingNew: boolean;
  effectiveSelectedId: number | null;
  globalActiveSalaryId: number | null;
  invalidateProfileDeps: () => void;
  setCreatingNew: Dispatch<SetStateAction<boolean>>;
  setSelectedProfileId: Dispatch<SetStateAction<number | null>>;
};

/** The selected profile: the create form, the read-only view or the editor. */
export function SalaryProfilePane({
  readOnly,
  creatingNew,
  effectiveSelectedId,
  globalActiveSalaryId,
  invalidateProfileDeps,
  setCreatingNew,
  setSelectedProfileId,
}: SalaryProfilePaneProps) {
  if (creatingNew)
    return (
      <ProfileCreatePanel
        onCancel={() => setCreatingNew(false)}
        onSaved={(newId) => {
          setCreatingNew(false);
          invalidateProfileDeps();
          if (newId !== undefined) setSelectedProfileId(newId);
        }}
      />
    );
  if (effectiveSelectedId == null)
    return <div className="text-faint text-xs">Select a profile.</div>;
  return readOnly ? (
    <ProfileDetail
      profileId={effectiveSelectedId}
      isActiveProfile={effectiveSelectedId === globalActiveSalaryId}
    />
  ) : (
    <ProfileEditPanel
      profileId={effectiveSelectedId}
      isActiveProfile={effectiveSelectedId === globalActiveSalaryId}
      onSaved={() => invalidateProfileDeps()}
    />
  );
}

export type SalaryProfileListProps = {
  canDeleteAny: boolean;
  canEdit: boolean;
  deleteError: string | null;
  duplicate: (sourceProfileId: number, currentName: string) => Promise<void>;
  creatingNew: boolean;
  effectiveSelectedId: number | null;
  globalActiveSalaryId: number | null;
  handleActivate: (id: number) => void;
  handleDelete: (id: number, name: string) => Promise<void>;
  profiles: RouterOutputs["salaryProfile"]["list"];
  renameMutation: ReturnType<typeof trpc.salaryProfile.update.useMutation>;
  setCreatingNew: Dispatch<SetStateAction<boolean>>;
  setSelectedProfileId: Dispatch<SetStateAction<number | null>>;
};

/** The profile list, with create, rename, activate, duplicate and delete. */
export function SalaryProfileList({
  canDeleteAny,
  canEdit,
  deleteError,
  duplicate,
  creatingNew,
  effectiveSelectedId,
  globalActiveSalaryId,
  handleActivate,
  handleDelete,
  profiles,
  renameMutation,
  setCreatingNew,
  setSelectedProfileId,
}: SalaryProfileListProps) {
  return (
    <div className="space-y-1.5">
      <ProfileSidebarHeader
        help="A Salary Profile sets each person's pay. You pick it separately from the Contribution Profile. The Paycheck page edits the active Salary Profile."
        onCreate={
          canEdit
            ? () => {
                setSelectedProfileId(null);
                setCreatingNew(true);
              }
            : undefined
        }
      />

      {profiles.map((p) => (
        <ProfileListRow
          key={p.id}
          name={p.name}
          isSelected={!creatingNew && effectiveSelectedId === p.id}
          isActive={globalActiveSalaryId === p.id}
          onSelect={() => {
            setCreatingNew(false);
            setSelectedProfileId(p.id);
          }}
          onRename={
            canEdit
              ? (name) => renameMutation.mutate({ id: p.id, name })
              : undefined
          }
          onActivate={canEdit ? () => handleActivate(p.id) : undefined}
          onDelete={
            canEdit && canDeleteAny
              ? () => handleDelete(p.id, p.name)
              : undefined
          }
          onDuplicate={canEdit ? () => duplicate(p.id, p.name) : undefined}
          meta={
            p.description ??
            (p.pinnedCount === 0
              ? "Empty"
              : `${p.pinnedCount} ${p.pinnedCount === 1 ? "job" : "jobs"} set`)
          }
        />
      ))}
      {deleteError && <FormError message={deleteError} className="mt-2 px-2" />}
    </div>
  );
}
