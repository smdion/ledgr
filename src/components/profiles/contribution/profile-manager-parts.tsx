import type { Dispatch, SetStateAction } from "react";
import type { RouterOutputs, trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";
import { FormError } from "@/components/ui/form-error";
import type { usePlanNamesUsing } from "@/lib/hooks/use-plans";
import { planInUseMessage } from "@/lib/pure/household/plans";
import { toast } from "@/lib/hooks/use-toast";
import { useToday } from "@/lib/hooks/use-today";
import { ProfileBarAmount } from "@/components/profiles/profile-tab-layout";
import {
  ProfileListRow,
  ProfileSidebarHeader,
} from "@/components/profiles/profile-sidebar";
import { confirm } from "@/components/ui/confirm-dialog";
import { TextAction } from "@/components/ui/text-action";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import type { useDuplicateProfile } from "@/components/budget/use-duplicate-profile";
import { SlidePanel } from "@/components/ui/slide-panel";
import { Tabs } from "@/components/ui/tabs";
import {
  ContributionAccountForm,
  type ContribAccountFormValues,
} from "@/components/contributions/contrib-account-form";
import { ProfileDetailPanel } from "./profile-detail-panel";
import { ProfileEditor } from "./profile-editor";
import { ProfileInlineEditor } from "./profile-inline-editor";
export function ProfileManagerTabs({
  viewMode,
  setViewMode,
  onAddAccount,
}: {
  viewMode: "profiles" | "compare";
  setViewMode: Dispatch<SetStateAction<"profiles" | "compare">>;
  /** Absent for a non-admin: adding an account is admin-only. */
  onAddAccount?: () => void;
}) {
  return (
    <div className="mb-4 flex items-center justify-between border-b">
      <Tabs
        look="underline-compact"
        value={viewMode}
        onChange={setViewMode}
        tabs={[
          { value: "profiles", label: "Profiles" },
          { value: "compare", label: "Compare" },
        ]}
      />
      {onAddAccount && (
        <TextAction tone="link" onClick={onAddAccount}>
          + Add Account
        </TextAction>
      )}
    </div>
  );
}

export function AddContributionAccountPanel({
  addingAccount,
  setAddingAccount,
  updateContributionAccount,
  createContributionAccount,
}: {
  addingAccount: boolean;
  setAddingAccount: Dispatch<SetStateAction<boolean>>;
  updateContributionAccount: ReturnType<
    typeof trpc.contribution.accounts.update.useMutation
  >;
  createContributionAccount: ReturnType<
    typeof trpc.contribution.accounts.create.useMutation
  >;
}) {
  return (
    <>
      <SlidePanel
        isOpen={addingAccount}
        onClose={() => setAddingAccount(false)}
        title="Add Contribution Account"
      >
        <ContributionAccountForm
          onSave={(data: ContribAccountFormValues) => {
            const { id, ...rest } = data;
            if (id != null) {
              updateContributionAccount.mutate({ id, ...rest });
            } else {
              createContributionAccount.mutate(rest);
            }
          }}
          onCancel={() => setAddingAccount(false)}
          isPending={
            createContributionAccount.isPending ||
            updateContributionAccount.isPending
          }
        />
      </SlidePanel>
    </>
  );
}

/** The bar's figures: contributions only, because a Salary Profile sets the pay. */
export function ProfileBarFigures({
  summary,
  isViewingNonActive,
}: {
  summary: RouterOutputs["contributionProfile"]["list"][number]["summary"];
  isViewingNonActive: boolean;
}) {
  const year = useToday().getFullYear();
  return (
    <>
      <ProfileBarAmount
        label="Contributions"
        amount={summary.annualContributions}
      />
      <ProfileBarAmount
        label="Employer Match"
        amount={summary.annualEmployerMatch}
      />
      <ViewNote text={VIEW_NOTES.fullYearRate} className="" />
      {/* A profile used as a switch is capped at each year's ages in the projection (its save warning names them). */}
      {isViewingNonActive && (
        <span className="text-faint">at {year}&apos;s IRS limits and ages</span>
      )}
    </>
  );
}

export function ProfileList({
  canEdit,
  setSelectedProfileId,
  setCreatingNew,
  profiles,
  creatingNew,
  effectiveSelectedId,
  activeContributionId,
  renameMutation,
  handleActivate,
  canDeleteAny,
  planNamesUsing,
  deleteMutation,
  duplicate,
}: {
  canEdit: boolean;
  setSelectedProfileId: Dispatch<SetStateAction<number | null>>;
  setCreatingNew: Dispatch<SetStateAction<boolean>>;
  profiles: RouterOutputs["contributionProfile"]["list"];
  creatingNew: boolean;
  effectiveSelectedId: number | null;
  activeContributionId: number | null;
  renameMutation: ReturnType<
    typeof trpc.contributionProfile.update.useMutation
  >;
  handleActivate: (id: number) => Promise<void>;
  canDeleteAny: boolean;
  planNamesUsing: ReturnType<typeof usePlanNamesUsing>;
  deleteMutation: ReturnType<
    typeof trpc.contributionProfile.delete.useMutation
  >;
  duplicate: ReturnType<typeof useDuplicateProfile>["duplicate"];
}) {
  return (
    <div className="space-y-1.5">
      <ProfileSidebarHeader
        help="A Contribution Profile sets what each person puts into each account, and what comes out of pay. Make more to compare them, here or in the Relocation tool."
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
          isActive={activeContributionId === p.id}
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
              ? async () => {
                  const usedBy = planNamesUsing("contribution", p.id);
                  if (usedBy.length > 0) {
                    toast.error(planInUseMessage("contribution", usedBy));
                    return;
                  }
                  if (await confirm(`Delete "${p.name}"?`, "Delete profile"))
                    deleteMutation.mutate({ id: p.id });
                }
              : undefined
          }
          onDuplicate={canEdit ? () => duplicate(p.id, p.name) : undefined}
          meta={
            <>
              <span>{formatCurrency(p.summary.annualContributions)}/yr</span>
              {p.summary.annualEmployerMatch > 0 && (
                <span className="text-green-600">
                  +{formatCurrency(p.summary.annualEmployerMatch)}
                </span>
              )}
            </>
          }
        />
      ))}

      {profiles.length <= 1 && (
        <p className="text-caption text-faint px-2 py-3 italic">
          Only one profile so far. Make another to compare a different set of
          contributions.
        </p>
      )}
      <FormError
        error={deleteMutation.error}
        prefix="Failed to delete profile"
        className="mt-2 px-2"
      />
      <FormError
        error={renameMutation.error}
        prefix="Failed to rename profile"
        className="mt-2 px-2"
      />
    </div>
  );
}

export function ProfileDetailSlot({
  creatingNew,
  setCreatingNew,
  invalidateProfileDeps,
  setSelectedProfileId,
  effectiveSelectedId,
  readOnly,
}: {
  creatingNew: boolean;
  setCreatingNew: Dispatch<SetStateAction<boolean>>;
  invalidateProfileDeps: () => void;
  setSelectedProfileId: Dispatch<SetStateAction<number | null>>;
  effectiveSelectedId: number | null;
  readOnly: boolean;
}) {
  if (creatingNew)
    return (
      <ProfileEditor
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
    <ProfileDetailPanel profileId={effectiveSelectedId} />
  ) : (
    <ProfileInlineEditor
      profileId={effectiveSelectedId}
      onSaved={() => invalidateProfileDeps()}
    />
  );
}
