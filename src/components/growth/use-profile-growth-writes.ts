"use client";

import { trpc } from "@/lib/trpc";
import { useRefreshMix } from "@/lib/hooks/use-refresh-mix";
import type {
  ProfileGrowthModel,
  TypedRate,
} from "@/lib/config/growth-model.schema";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { MixSaveRows } from "./growth-draft";

/** A Retirement profile's growth-model writes: its growth choice, its returns, its Custom rows and
 *  the household's typed rates, each refreshing what reads the growth model. The profile's growth
 *  card, the growth question and the Retirement page's Profile settings band all save through this,
 *  so they save alike. */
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
  const saveRates = trpc.growthModel.saveTypedRates.useMutation({
    onSuccess: afterWrite,
  });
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
