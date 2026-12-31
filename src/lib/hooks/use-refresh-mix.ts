"use client";

import { trpc } from "@/lib/trpc";

/** Re-reads everything outside the projection that shows a profile's mix or growth line. Call it
 *  after a write that changes a mix. */
export function useRefreshMix() {
  const utils = trpc.useUtils();
  return () =>
    Promise.all([
      utils.growthModel.get.invalidate(),
      utils.growthModel.listUnanswered.invalidate(),
      utils.systemGlidePaths.list.invalidate(),
      utils.investments.getHoldingsOverview.invalidate(),
      utils.investments.computeYearReturnRanges.invalidate(),
    ]);
}
