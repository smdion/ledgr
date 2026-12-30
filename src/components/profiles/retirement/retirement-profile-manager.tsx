"use client";

import { useState, type ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { FormError } from "@/components/ui/form-error";
import { confirm } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useDuplicateProfile } from "@/components/budget/use-duplicate-profile";
import {
  ProfileListRow,
  ProfileSidebarHeader,
} from "@/components/profiles/profile-sidebar";
import { GrowthQuestion } from "@/components/growth/growth-question";
import { ProfileTabLayout } from "../profile-tab-layout";
import { RetirementProfileCreatePanel } from "./retirement-profile-create-panel";
import { TaxLawYear, taxLawYearLabel } from "./tax-law-year";
import { useInvalidateRetirement } from "./use-invalidate-retirement";

/**
 * Profiles → Retirement: the bar and the profile list around the viewed profile's assumptions
 * (`children`). A row click views a profile without activating it. A new profile is always a full
 * copy of one the household picks.
 */
export function RetirementProfileManager({
  locked,
  viewingProfileId,
  onViewingProfileChange,
  children,
}: {
  /** The profile tabs' shared padlock; locked shows the bar's tax-law year as text. */
  locked: boolean;
  /** Local "view without activating" selection, owned by the parent so it
   *  can be threaded into RetirementProfileTab's `profileId` prop too. */
  viewingProfileId: number | null;
  onViewingProfileChange: (id: number) => void;
  children: ReactNode;
}) {
  const admin = isAdmin(useUser());
  const invalidate = useInvalidateRetirement();
  const [activeRetirementId, setActiveRetirementId] =
    useActiveRetirementProfile();
  const { data: profiles, isLoading } =
    trpc.retirement.retirementProfiles.list.useQuery();

  const validIds = (profiles ?? []).map((p) => p.id);
  const { profileId: activeId } = useEffectiveProfileId("retirement", {
    validIds,
    localSelection: null,
    activeProfileId: activeRetirementId,
  });
  const { profileId: viewingId } = useEffectiveProfileId("retirement", {
    validIds,
    localSelection: viewingProfileId,
    activeProfileId: activeRetirementId,
  });

  const [creatingNew, setCreatingNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settled = {
    onSuccess: () => {
      invalidate();
      setError(null);
    },
    onError: (e: { message: string }) => setError(e.message),
  };
  const renameMutation =
    trpc.retirement.retirementProfiles.update.useMutation(settled);
  const deleteMutation =
    trpc.retirement.retirementProfiles.delete.useMutation(settled);
  // The copy opens for viewing; the active profile stays until the
  // household activates the copy with one click.
  const duplicateMutation =
    trpc.retirement.retirementProfiles.duplicate.useMutation({
      onSuccess: (created) => {
        invalidate();
        onViewingProfileChange(created.id);
      },
    });
  const { duplicate } = useDuplicateProfile(duplicateMutation);

  // No profiles until the first retirement settings are saved;
  // RetirementProfileTab offers that first save until then.
  if (!isLoading && (!profiles || profiles.length === 0)) return children;

  const canDeleteAny = validIds.length > 1;
  const viewed = creatingNew
    ? undefined
    : profiles?.find((p) => p.id === viewingId);

  const handleDelete = async (id: number, name: string) => {
    const ok = await confirm(
      `Delete "${name}"? This removes its retirement assumptions for every household member. This cannot be undone.`,
      "Delete profile",
    );
    if (ok) deleteMutation.mutate({ id });
  };

  return (
    <ProfileTabLayout
      profileName={viewed?.name}
      activeProfileName={profiles?.find((p) => p.id === activeId)?.name}
      isViewingNonActive={viewingId !== activeId}
      onActivate={
        admin && viewed ? () => setActiveRetirementId(viewed.id) : undefined
      }
      figures={
        viewed && (
          <TaxLawYear
            profile={viewed}
            canEdit={admin && !locked}
            onError={setError}
          />
        )
      }
      help="Tax law is the tax year whose figures (brackets, limits, LTCG, Medicare surcharge) price this profile's projections. Latest (auto) follows the newest data as it's added each year. Choose a year to keep this profile's numbers the same after a newer year is added."
      list={
        <div className="space-y-1.5">
          <ProfileSidebarHeader
            help="A Retirement Profile is a complete set of retirement assumptions: its own retirement age, inflation, withdrawal strategy and the rest. Changing one profile never changes another. A new profile starts as a full copy of the one you pick, to explore a variant (retire two years earlier, a different strategy)."
            onCreate={
              admin && profiles ? () => setCreatingNew(true) : undefined
            }
          />
          {isLoading && <Skeleton className="h-16" />}

          {profiles?.map((p) => (
            <ProfileListRow
              key={p.id}
              name={p.name}
              isSelected={!creatingNew && p.id === viewingId}
              isActive={p.id === activeId}
              onSelect={() => {
                setCreatingNew(false);
                onViewingProfileChange(p.id);
              }}
              onRename={
                admin
                  ? (name) => renameMutation.mutate({ id: p.id, name })
                  : undefined
              }
              onActivate={admin ? () => setActiveRetirementId(p.id) : undefined}
              onDuplicate={admin ? () => duplicate(p.id, p.name) : undefined}
              onDelete={
                admin && canDeleteAny
                  ? () => handleDelete(p.id, p.name)
                  : undefined
              }
              meta={`Tax law: ${taxLawYearLabel(p.taxParamsYear)}`}
            />
          ))}
          {error && <FormError message={error} className="mt-2 px-2" />}
        </div>
      }
    >
      {creatingNew && profiles ? (
        <RetirementProfileCreatePanel
          profiles={profiles}
          defaultSourceId={viewingId ?? profiles[0]!.id}
          onCancel={() => setCreatingNew(false)}
          onSaved={(newId) => {
            setCreatingNew(false);
            onViewingProfileChange(newId);
          }}
        />
      ) : (
        <div className="space-y-4">
          <GrowthQuestion />
          {children}
        </div>
      )}
    </ProfileTabLayout>
  );
}
