"use client";

import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import type { TypedRate } from "@/lib/config/growth-model.schema";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { ReturnSource } from "@/lib/constants/return-source";
import type { MixSaveRows } from "./growth-draft";

/** A Retirement profile's growth-model writes: its growth choice, its returns, its Custom rows and
 *  the household's typed rates, each done once the page shows it. The profile's growth
 *  card, the growth question and the Retirement page's Profile settings band all save through this,
 *  so they save alike. */
export function useProfileGrowthWrites(retirementProfileId: number) {
  const pick = trpc.growthModel.setGrowthChoice.useMutation(WAITS_FOR_REFRESH);
  const saveCustom =
    trpc.growthModel.saveCustomGlidePath.useMutation(WAITS_FOR_REFRESH);
  const returns =
    trpc.growthModel.setReturnSource.useMutation(WAITS_FOR_REFRESH);
  const saveRates =
    trpc.growthModel.saveTypedRates.useMutation(WAITS_FOR_REFRESH);
  const writes = [pick, saveCustom, returns, saveRates];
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
    pickReturns: (returnSource: ReturnSource) => {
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
    saveRates: (rows: TypedRate[], expectedRevision: string) => {
      clear();
      return saveRates.mutateAsync({
        retirementProfileId,
        rows,
        expectedRevision,
      });
    },
  };
}
