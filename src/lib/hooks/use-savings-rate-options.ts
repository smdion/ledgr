"use client";

/**
 * What every savings rate counts (employer match, Portfolio money). Admins save
 * it to settings, others keep it in this browser; the store below updates all.
 */
import { useCallback, useSyncExternalStore } from "react";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { useUser, isAdmin } from "@/lib/context/user-context";
import {
  SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
  SK_SAVINGS_RATE_MATCH,
} from "@/lib/constants/settings-keys";
import { oneOf, readBrowserJson } from "@/lib/hooks/browser-storage";
import { isRecord } from "@/lib/utils/is-record";
import { excludesSavingsMatch } from "@/lib/pure/contributions/savings-match-switch";

/** "auto": leave the match out at or above the high-income line. */
type MatchChoice = "auto" | "include" | "exclude";

type Choices = { match: MatchChoice | null; portfolio: boolean | null };

const isMatch = oneOf(["auto", "include", "exclude", null] as const);
const isPortfolio = oneOf([true, false, null] as const);
/** What this browser saved: either choice may be missing. */
const isSavedChoices = (v: unknown): v is Partial<Choices> =>
  isRecord(v) &&
  (v.match === undefined || isMatch(v.match)) &&
  (v.portfolio === undefined || isPortfolio(v.portfolio));

const STORAGE_KEY = "ledgr-savings-rate-options";
const EMPTY: Choices = { match: null, portfolio: null };
let current: Choices = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load(): Choices {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    current = { ...EMPTY, ...readBrowserJson(STORAGE_KEY, isSavedChoices) };
  }
  return current;
}

function update(next: Partial<Choices>, remember: boolean) {
  current = { ...load(), ...next };
  if (remember) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // not persisted in this browser; the session still updates
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** This browser's own switches (the savings rate reading resolves the saved ones), and the
 *  toggles, which flip a switch from what the rate shows now. */
export function useSavingsRateChoices() {
  const canSave = isAdmin(useUser());
  const [, setSavedMatch] = usePersistedSetting<MatchChoice>(
    SK_SAVINGS_RATE_MATCH,
    "auto",
  );
  const [, setSavedPortfolio] = usePersistedSetting<boolean>(
    SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
    true,
  );
  const choices = useSyncExternalStore(subscribe, load, () => EMPTY);
  // The store updates every component now; the setting (admins) persists it.
  const toggleMatch = useCallback(
    (excludedNow: boolean) => {
      const next: MatchChoice = excludedNow ? "include" : "exclude";
      update({ match: next }, !canSave);
      if (canSave) setSavedMatch(next);
    },
    [canSave, setSavedMatch],
  );
  const togglePortfolio = useCallback(
    (includedNow: boolean) => {
      update({ portfolio: !includedNow }, !canSave);
      if (canSave) setSavedPortfolio(!includedNow);
    },
    [canSave, setSavedPortfolio],
  );
  return {
    match: choices.match ?? undefined,
    includePortfolio: choices.portfolio ?? undefined,
    toggleMatch,
    togglePortfolio,
  };
}

/** Whether the match is left out, for the surfaces that don't show the rate itself. */
export function useSavingsRateOptions(highIncome: boolean): {
  excludeMatch: boolean;
} {
  const [savedMatch] = usePersistedSetting<MatchChoice>(
    SK_SAVINGS_RATE_MATCH,
    "auto",
  );
  const choices = useSyncExternalStore(subscribe, load, () => EMPTY);
  return {
    excludeMatch: excludesSavingsMatch(choices.match ?? savedMatch, highIncome),
  };
}
