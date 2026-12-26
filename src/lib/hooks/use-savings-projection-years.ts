"use client";

import { SK_SAVINGS_PROJECTION_YEARS } from "@/lib/constants/settings-keys";
import { isWholeNumber } from "@/lib/hooks/browser-storage";
import { useViewChoice } from "@/lib/hooks/use-view-choice";

/** The years the Savings page projects: every upcoming savings figure counts
 *  the planned spending in these years. A viewer's own choice, like a tab. */
export function useSavingsProjectionYears() {
  return useViewChoice<number>(SK_SAVINGS_PROJECTION_YEARS, 3, {
    fits: isWholeNumber,
  });
}
