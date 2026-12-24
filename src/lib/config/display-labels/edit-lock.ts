// The padlock's words, apart from the display-labels index so every page with a padlock bundles
// only these.

export type EditLockWords = { unlock: string; lock: string };

/** What every padlock says: its state, and why a viewer without the page's permission can't
 *  edit (the permission is the page's own, not always admin). */
export const EDIT_LOCK_STATE_WORDS = {
  viewOnly: "View only — unlock to edit",
  editing: "Editing",
  noPermission: "Your account can't edit this",
} as const;

/** What a padlock unlocks: a panel's own, or the one lock for profile editing that every page
 *  editing a profile shares (EDIT_LOCK_KEYS.profileEditLocked). */
export const EDIT_LOCK_WORDS = {
  own: { unlock: "Unlock to edit", lock: "Lock editing" },
  profileEditLocked: {
    unlock: "Unlock profile editing on every page",
    lock: "Lock profile editing on every page",
  },
} as const satisfies Record<string, EditLockWords>;
