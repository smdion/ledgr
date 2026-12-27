"use client";

import {
  DEFAULT_SAVINGS_PROJECTION_YEARS,
  SK_SAVINGS_PROJECTION_YEARS,
} from "@/lib/constants/settings-keys";
import { isWholeNumber } from "@/lib/hooks/browser-storage";
import { useViewChoice } from "@/lib/hooks/use-view-choice";

/** The years the Savings page projects: every upcoming savings figure counts
 *  the planned spending in these years. A viewer's own choice, like a tab. The
 *  chat judges a goal's status on the household's saved one. */
export function useSavingsProjectionYears() {
  return useViewChoice<number>(
    SK_SAVINGS_PROJECTION_YEARS,
    DEFAULT_SAVINGS_PROJECTION_YEARS,
    { fits: isWholeNumber },
  );
}
