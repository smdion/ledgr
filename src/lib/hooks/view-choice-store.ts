"use client";

/**
 * Choices kept in this browser, one store for every hook on a storage key, so
 * a change shows everywhere at once. View choices live under `view:<key>`.
 */
import { useCallback, useSyncExternalStore } from "react";
import { parseStoredJson, type StoredFits } from "@/lib/hooks/browser-storage";

/** Choices made this session: storage only keeps them, so a refused write still shows. */
const made = new Map<string, unknown>();
/** The last text read per key and what it parsed to, so a read returns the same value. */
const lastRead = new Map<string, { text: string | null; value: unknown }>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readStored<T>(storageKey: string, fits: StoredFits<T>): T | undefined {
  let text: string | null = null;
  try {
    text = localStorage.getItem(storageKey);
  } catch {
    // storage unavailable (private window, blocked site data): unset
  }
  const last = lastRead.get(storageKey);
  if (last === undefined || last.text !== text) {
    const value =
      text === null ? undefined : parseStoredJson(storageKey, text, fits);
    lastRead.set(storageKey, { text, value });
    return value;
  }
  return fits(last.value) ? last.value : undefined;
}

/** The storage key of a view choice on `key`. */
export const viewChoiceKey = (key: string) => `view:${key}`;

/** This browser's choice under `storageKey` when `enabled` (undefined when
 *  none, and before mount), and its setter. `remember: false` changes this
 *  session only, for a choice saved elsewhere. */
export function useBrowserChoice<T>(
  storageKey: string,
  fits: StoredFits<T>,
  enabled: boolean,
): [T | undefined, (value: T, remember?: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      if (!enabled) return undefined;
      const mine = made.get(storageKey);
      return made.has(storageKey) && fits(mine)
        ? mine
        : readStored(storageKey, fits);
    },
    () => undefined,
  );
  const set = useCallback(
    (next: T, remember = true) => {
      made.set(storageKey, next);
      if (remember) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // storage refused: the choice lasts this session only
        }
      }
      listeners.forEach((listener) => listener());
    },
    [storageKey],
  );
  return [value, set];
}
