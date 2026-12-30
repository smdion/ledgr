"use client";

import { trpc } from "@/lib/trpc";

/** Re-reads everything outside the projection that shows a profile's mix or growth line. Call it
 *  after a write that changes a mix, or the retirement age that a built-in mix and the growth rule
 *  follow. */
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

/** Re-reads everything a Retirement Profile's own settings change: its rows, the projection, and
 *  the mix and growth line that follow its retirement age. */
export function useRefreshRetirementPlan() {
  const utils = trpc.useUtils();
  const refreshMix = useRefreshMix();
  return () =>
    Promise.all([
      utils.retirement.invalidate(),
      utils.projection.invalidate(),
      refreshMix(),
    ]);
}
