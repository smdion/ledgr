"use client";

import {
  DEFAULT_SAVINGS_PROJECTION_YEARS,
  SK_SAVINGS_PROJECTION_YEARS,
} from "@/lib/constants/settings-keys";
import { isWholeNumber } from "@/lib/hooks/browser-storage";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { isAdmin, useUser } from "@/lib/context/user-context";

/** The years the Savings page projects: every upcoming savings figure counts
 *  the planned spending in these years. A viewer's own choice stays in their
 *  browser, like a tab, but the household's saved one moves figures: the
 *  server judges a goal's status on it. */
export function useSavingsProjectionYears() {
  return usePersistedSetting<number>(
    SK_SAVINGS_PROJECTION_YEARS,
    DEFAULT_SAVINGS_PROJECTION_YEARS,
    { fits: isWholeNumber, browserOnly: !isAdmin(useUser()) },
  );
}
