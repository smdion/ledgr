"use client";

import { trpc } from "@/lib/trpc";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import type { MixSaveRows } from "./growth-draft";

/** A Retirement profile's growth-model writes: its glide path pick, its growth choice and its
 *  Custom rows, each refreshing what reads the growth model. The profile's growth card and the
 *  Retirement page's Profile settings band both save through this, so they save alike. */
export function useProfileGrowthWrites(retirementProfileId: number) {
  const utils = trpc.useUtils();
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
  const writes = [pick, growth, saveCustom];
  // Each write starts by clearing every earlier failure, so the error shown is the latest one's.
  const clear = () => writes.forEach((w) => w.reset());
  return {
    afterWrite,
    pending: writes.some((w) => w.isPending),
    /** The latest write's error, while it stands; the screen shows it. */
    error: writes.find((w) => w.error)?.error ?? null,
    pick: (glidePath: ProfileGrowthModel["glidePath"]) => {
      clear();
      pick.mutate({ retirementProfileId, glidePath });
    },
    setGrowth: (choice: ProfileGrowthModel["growth"]) => {
      clear();
      growth.mutate({ retirementProfileId, growth: choice });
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
