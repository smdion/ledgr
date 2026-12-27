"use client";

import { Lock, LockOpen } from "lucide-react";
import { useLocalBoolean } from "@/lib/hooks/use-local-storage";
import {
  EDIT_LOCK_STATE_WORDS,
  EDIT_LOCK_WORDS,
  type EditLockWords,
} from "@/lib/config/display-labels/edit-lock";

type ToggleProps = {
  locked: boolean;
  onToggle: () => void;
  /** Pass `!canEdit`: renders a static lock with a tooltip explaining why, not the toggle. */
  disabled?: boolean;
  /** Placement classes from the parent. */
  className?: string;
};

/** A panel's own padlock: it locks only what it sits on. */
export const EditLockToggle = (props: ToggleProps) => (
  <LockToggle {...props} words={EDIT_LOCK_WORDS.own} />
);

/** The padlock of EDIT_LOCK_KEYS.profileEditLocked, on every page that edits profiles. */
export const ProfileLockToggle = (props: ToggleProps) => (
  <LockToggle {...props} words={EDIT_LOCK_WORDS.profileEditLocked} />
);

/**
 * The padlock edit lock of every in-place-editable table/panel, in its lock's words. Locked is
 * the default: a panel opens read-only until the user unlocks it.
 */
function LockToggle({
  locked,
  onToggle,
  disabled,
  className = "",
  words,
}: ToggleProps & { words: EditLockWords }) {
  if (disabled) {
    return (
      <span
        title={EDIT_LOCK_STATE_WORDS.noPermission}
        aria-label={EDIT_LOCK_STATE_WORDS.noPermission}
        className={`text-faint shrink-0 ${className}`}
      >
        <Lock className="h-3.5 w-3.5" />
      </span>
    );
  }
  // Says what state it's in, not just an icon: a locked page otherwise
  // looks broken (fields that won't edit, no reason given).
  return (
    <button
      type="button"
      onClick={onToggle}
      title={locked ? words.unlock : words.lock}
      aria-label={locked ? words.unlock : words.lock}
      className={`text-caption inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 whitespace-nowrap transition-colors ${className} ${
        locked
          ? "text-faint hover:text-primary"
          : "bg-amber-50 text-amber-700 hover:text-amber-900"
      }`}
    >
      {locked ? (
        <Lock className="h-3.5 w-3.5" />
      ) : (
        <LockOpen className="h-3.5 w-3.5" />
      )}
      <span>
        {locked
          ? EDIT_LOCK_STATE_WORDS.viewOnly
          : EDIT_LOCK_STATE_WORDS.editing}
      </span>
    </button>
  );
}

/**
 * localStorage keys for each lock. Each surface keeps its own key — unlocking
 * one panel must not silently unlock another.
 */
export const EDIT_LOCK_KEYS = {
  /** One lock for every surface that edits Salary/Contribution/Budget/Savings Profile data (Budget
   *  page tabs, Savings allocations, Paycheck profile editing). */
  profileEditLocked: "ledgr:budget:locked",
  /** Portfolio: fixing a balance in the latest snapshot. Separate from the profile lock, since it
   *  edits unrelated data. */
  portfolioSnapshotEditLocked: "ledgr:portfolio-snapshot:locked",
  /** Performance: editing the year table's figures in place. */
  performanceTableEditLocked: "ledgr:performance-table:locked",
  /** House: the Property Taxes card's records. */
  propertyTaxesEditLocked: "ledgr:property-taxes:locked",
  /** Upkeep → Utilities: one utility's card, by its service id. */
  utilityEditLocked: (serviceId: number) => `ledgr:utility:${serviceId}:locked`,
} as const;

/**
 * `[locked, toggle]` persisted under `key`, defaulting to locked.
 * Convention helper so callers don't re-spell the `useLocalBoolean(key, true)`
 * call (and can't accidentally default one panel to unlocked).
 */
export function useEditLock(key: string): [boolean, () => void] {
  const [locked, setLocked] = useLocalBoolean(key, true);
  return [locked, () => setLocked(!locked)];
}
