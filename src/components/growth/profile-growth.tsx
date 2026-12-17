"use client";

import { trpc } from "@/lib/trpc";
import { useUser, isAdmin, hasPermission } from "@/lib/context/user-context";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { GROWTH_SETTINGS_HREF } from "@/lib/config/growth-links";
import { ProfileGrowthCard } from "./profile-growth-card";
import { GrowthModelNotes } from "./growth-model-notes";
import { useProfileGrowthWrites } from "./use-profile-growth-writes";

/** A Retirement profile's growth card, read and saved through the growth model's procedures,
 *  with the notes the move to one glide path left. */
export function ProfileGrowth({
  retirementProfileId,
  locked,
}: {
  retirementProfileId: number;
  /** The profile tabs' shared padlock; locked shows the card read-only. */
  locked: boolean;
}) {
  const user = useUser();
  const query = trpc.growthModel.get.useQuery({ retirementProfileId });
  const profiles = trpc.retirement.retirementProfiles.list.useQuery();
  const profile = profiles.data?.find((p) => p.id === retirementProfileId);
  const writes = useProfileGrowthWrites(retirementProfileId);

  if (queryPending(query))
    return (
      <QueryBoundary
        query={query}
        what="growth and glide path"
        fallback={<Skeleton className="h-24 w-full" />}
      />
    );
  const model = query.data;
  if (!model) return null;
  const failed = writes.error;

  return (
    <div className="bg-surface-elevated mb-4 rounded-lg border p-3 print:hidden">
      <GrowthModelNotes
        modelNotes={model.notes}
        editable={isAdmin(user) && !locked}
        retirementProfileId={retirementProfileId}
        profileName={profile?.name ?? null}
        onUsed={writes.afterWrite}
      />
      {failed && (
        <p role="alert" className="mb-2 text-xs text-red-600">
          {failed.message}
        </p>
      )}
      <ProfileGrowthCard
        model={model}
        settingsHref={GROWTH_SETTINGS_HREF}
        editable={hasPermission(user, "scenario") && !locked}
        pending={writes.pending}
        onPick={writes.pick}
        onGrowth={writes.setGrowth}
        onSaveCustom={(rows) => writes.saveCustom(rows, model.revision)}
      />
    </div>
  );
}
