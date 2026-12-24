"use client";

import { trpc } from "@/lib/trpc";

/** Refreshes every page that reads the year-end history. For a save that
 *  changes a past year's figures or closes a year. */
export function useInvalidateYearEnd(): () => Promise<unknown> {
  const utils = trpc.useUtils();
  return () =>
    Promise.all([
      utils.historical.invalidate(),
      utils.netWorth.invalidate(),
      utils.milestones.invalidate(),
      utils.projection.readings.invalidate(),
      utils.performance.computeSummary.invalidate(),
      utils.assets.computeSummary.invalidate(),
      utils.taxBuckets.computeBreakdown.invalidate(),
    ]);
}
