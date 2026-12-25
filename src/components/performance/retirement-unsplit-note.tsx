"use client";

/** The Retirement rollup's missing years, named while its tab is open. */
import { PERF_CATEGORY_RETIREMENT } from "@/lib/config/display-labels";
import { retirementUnsplitSays } from "@/lib/config/display-labels/performance-tips";

export function RetirementUnsplitNote({
  activeCategory,
  years,
}: {
  activeCategory: string;
  /** The summary's retirementUnsplitYears. */
  years: readonly number[];
}) {
  if (activeCategory !== PERF_CATEGORY_RETIREMENT || years.length === 0)
    return null;
  return (
    <p className="w-full text-xs text-amber-600">
      {retirementUnsplitSays(years)}
    </p>
  );
}
