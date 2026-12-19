import type { Dispatch, SetStateAction } from "react";
import type { RouterOutputs, trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";
import { FormError } from "@/components/ui/form-error";
import type { usePlanNamesUsing } from "@/lib/hooks/use-plans";
import { planInUseMessage } from "@/lib/pure/household/plans";
import { toast } from "@/lib/hooks/use-toast";
import { ProfileBarAmount } from "@/components/profiles/profile-tab-layout";
import {
  ProfileListRow,
  ProfileSidebarHeader,
} from "@/components/profiles/profile-sidebar";
import { confirm } from "@/components/ui/confirm-dialog";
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
  canEdit,
  setAddingAccount,
}: {
  viewMode: "profiles" | "compare";
  setViewMode: Dispatch<SetStateAction<"profiles" | "compare">>;
  canEdit: boolean;
  setAddingAccount: Dispatch<SetStateAction<boolean>>;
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
      {canEdit && (
        <button
          type="button"
          onClick={() => setAddingAccount(true)}
          className="text-caption mb-1.5 font-medium text-blue-600 hover:text-blue-700"
        >
          + Add Account
        </button>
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
      {/* Held to this year's IRS limits at this year's ages; a
          profile used as a switch is capped at each year's
          ages in the projection (its save warning names them). */}
      {isViewingNonActive && (
        <span className="text-faint">
          at {new Date().getFullYear()}&apos;s IRS limits and ages
        </span>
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
        help="A Contribution Profile sets what each person contributes and has deducted. Create more to compare contribution strategies, then use them in the Relocation tool. Each budget mode can link its own (see the mode's settings)."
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
                  if (await confirm(`Delete profile "${p.name}"?`)) {
                    deleteMutation.mutate({ id: p.id });
                  }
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
          Only one profile so far. Create another to model a different
          contribution strategy.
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
