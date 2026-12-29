"use client";

import { trpc } from "@/lib/trpc";
import { useRefreshMix } from "@/lib/hooks/use-refresh-mix";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { MixSaveRows } from "./growth-draft";

/** A Retirement profile's growth-model writes: its growth choice, its returns and its Custom rows,
 *  each refreshing what reads the growth model. The profile's growth card, the growth question and
 *  the Retirement page's Profile settings band all save through this, so they save alike. */
export function useProfileGrowthWrites(retirementProfileId: number) {
  const utils = trpc.useUtils();
  const refreshMix = useRefreshMix();
  const afterWrite = () =>
    Promise.all([refreshMix(), utils.projection.invalidate()]);
  const pick = trpc.growthModel.setGrowthChoice.useMutation({
    onSuccess: afterWrite,
  });
  const saveCustom = trpc.growthModel.saveCustomGlidePath.useMutation({
    onSuccess: afterWrite,
  });
  const returns = trpc.growthModel.setReturnSource.useMutation({
    onSuccess: afterWrite,
  });
  const writes = [pick, saveCustom, returns];
  // Each write starts by clearing every earlier failure, so the error shown is the latest one's.
  const clear = () => writes.forEach((w) => w.reset());
  return {
    pending: writes.some((w) => w.isPending),
    /** The latest write's error, while it stands; the screen shows it. */
    error: writes.find((w) => w.error)?.error ?? null,
    pick: (growthChoice: GlidePathKey) => {
      clear();
      pick.mutate({ retirementProfileId, growthChoice });
    },
    pickReturns: (returnSource: ProfileGrowthModel["returns"]["source"]) => {
      clear();
      returns.mutate({ retirementProfileId, returnSource });
    },
    saveCustom: (rows: MixSaveRows, expectedRevision: string) => {
      clear();
      return saveCustom.mutateAsync({
        retirementProfileId,
        rows,
        expectedRevision,
      });
    },
  };
}
