"use client";

import { useUser, isAdmin } from "@/lib/context/user-context";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import type { StoredFits } from "@/lib/hooks/browser-storage";

/** Whether this user's view choices stay in their own browser: the setting
 *  save is admin-only, so anyone else's would be refused. */
function useViewChoiceBrowserOnly(): boolean {
  return !isAdmin(useUser());
}

/** A pure view choice (a tab, a column toggle): an admin's is saved for the
 *  household, anyone else's stays in their browser. A choice that moves
 *  figures is not one: its save refreshes none. */
export function useViewChoice<T extends string | number | boolean | null>(
  key: string,
  defaultValue: T,
  options?: { fits?: StoredFits<T> },
): [T, (value: T) => void, boolean] {
  const browserOnly = useViewChoiceBrowserOnly();
  return usePersistedSetting<T>(key, defaultValue, {
    ...options,
    browserOnly,
    movesNoFigure: true,
  });
}

/** An integer view choice (a width), read as useIntegerSetting reads it. */
export function useIntegerViewChoice(
  key: string,
  unset: number,
): [number, (value: number) => void, boolean] {
  const browserOnly = useViewChoiceBrowserOnly();
  return useIntegerSetting(key, unset, { browserOnly, movesNoFigure: true });
}
