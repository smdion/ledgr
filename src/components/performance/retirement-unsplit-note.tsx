"use client";

/** The Retirement rollup's missing years, named while its tab is open. */
import { PERF_CATEGORY_RETIREMENT } from "@/lib/config/display-labels";
import {
  retirementUnsplitSays,
  type UnsplitYear,
} from "@/lib/config/display-labels/performance-tips";
import { Callout } from "@/components/ui/callout";

export function RetirementUnsplitNote({
  activeCategory,
  years,
}: {
  activeCategory: string;
  /** The summary's retirementUnsplitYears. */
  years: readonly UnsplitYear[];
}) {
  if (activeCategory !== PERF_CATEGORY_RETIREMENT || years.length === 0)
    return null;
  return (
    <Callout tone="warn" className="w-full">
      {retirementUnsplitSays(years)}
    </Callout>
  );
}
