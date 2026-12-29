"use client";

import { trpc } from "@/lib/trpc";
import { useUser, hasPermission, isAdmin } from "@/lib/context/user-context";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { GROWTH_SETTINGS_HREF } from "@/lib/config/growth-links";
import { ProfileGrowthCard } from "./profile-growth-card";
import { useProfileGrowthWrites } from "./use-profile-growth-writes";

/** A Retirement profile's growth card, read and saved through the growth model's procedures,
 *  with a note naming each stored choice this version can't read. */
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
    <div className="bg-surface-sunken rounded-lg p-3 print:hidden">
      <ProfileGrowthCard
        model={model}
        settingsHref={GROWTH_SETTINGS_HREF}
        editable={hasPermission(user, "scenario") && !locked}
        ratesEditable={isAdmin(user) && !locked}
        pending={writes.pending}
        onPick={writes.pick}
        onPickReturns={writes.pickReturns}
        onSaveCustom={(rows) => writes.saveCustom(rows, model.revision)}
        onSaveRates={(rows) =>
          writes.saveRates(rows, model.typedRates.revision)
        }
      />
      {failed && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {failed.message}
        </p>
      )}
      {model.notes.map((text) => (
        <p
          key={text}
          role="note"
          className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-700"
        >
          {text}
        </p>
      ))}
    </div>
  );
}
