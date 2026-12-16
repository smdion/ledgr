"use client";

import { trpc } from "@/lib/trpc";
import { useUser, isAdmin, hasPermission } from "@/lib/context/user-context";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { GROWTH_SETTINGS_HREF } from "@/lib/config/growth-links";
import { ProfileGrowthCard } from "./profile-growth-card";
import { GrowthModelNotes } from "./growth-model-notes";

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
  const utils = trpc.useUtils();
  const input = { retirementProfileId };
  const query = trpc.growthModel.get.useQuery(input);
  const profiles = trpc.retirement.retirementProfiles.list.useQuery();
  const profile = profiles.data?.find((p) => p.id === retirementProfileId);
  const afterWrite = () =>
    Promise.all([
      utils.growthModel.get.invalidate(),
      utils.growthRates.get.invalidate(),
      utils.systemGlidePaths.list.invalidate(),
      utils.projection.invalidate(),
    ]);
  const pick = trpc.growthModel.setGlidePath.useMutation({
    onSuccess: afterWrite,
  });
  const growth = trpc.growthModel.setGrowth.useMutation({
    onSuccess: afterWrite,
  });
  const saveCustom = trpc.growthModel.saveCustomGlidePath.useMutation({
    onSuccess: afterWrite,
  });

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
  const writes = [pick, growth, saveCustom];
  const failed = writes.find((w) => w.error)?.error;

  return (
    <div className="bg-surface-elevated mb-4 rounded-lg border p-3 print:hidden">
      <GrowthModelNotes
        modelNotes={model.notes}
        editable={isAdmin(user) && !locked}
        retirementProfileId={retirementProfileId}
        profileName={profile?.name ?? null}
        onUsed={afterWrite}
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
        pending={writes.some((w) => w.isPending)}
        onPick={(glidePath) => pick.mutate({ ...input, glidePath })}
        onGrowth={(choice) => growth.mutate({ ...input, growth: choice })}
        onSaveCustom={(rows) =>
          saveCustom.mutateAsync({
            ...input,
            rows,
            expectedRevision: model.revision,
          })
        }
      />
    </div>
  );
}
