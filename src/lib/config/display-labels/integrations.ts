// Integrations labels: what Settings → Integrations says about its connections' checks, and its
// credential forms' fields.

import type { ApiSyncDirection } from "@/lib/config/enum-values";

/** Credential-form field labels/placeholders per service (the forms themselves differ). */
export const SERVICE_CREDENTIAL_FIELDS = {
  ynab: {
    token: { label: "Personal Access Token", placeholder: "Enter YNAB token" },
    budget: { label: "Budget" },
  },
  actual: {
    url: {
      label: "Server URL",
      placeholder: "https://actual.example.com",
      help: "The address Ledgr's server uses to call the Actual API directly — often an internal/LAN address, and commonly different from what you'd type in a browser (reverse proxy, SSO, etc. can sit in front of the public one).",
    },
    apiKey: { label: "API Key", placeholder: "Enter API key" },
    budgetSyncId: { label: "Budget Sync ID", placeholder: "Budget sync UUID" },
    externalUrl: {
      label: "External URL (optional)",
      placeholder: "e.g. https://actual.mydomain.com",
      help: "The address you'd actually open in a browser to view Actual — used for the nav link to your budget.",
    },
  },
} as const;

/** A mapping's sync direction on its chip: words, colour, and the direction a click moves to. */
export const SYNC_DIRECTION_CHIPS = {
  pull: { label: "→ pull", color: "blue", next: "push" },
  push: { label: "← push", color: "green", next: "both" },
  both: { label: "⇄ both", color: "purple", next: "pull" },
} as const satisfies Record<
  ApiSyncDirection,
  { label: string; color: string; next: ApiSyncDirection }
>;

/** SimpleFIN's Remove confirm: the question and the action's words. */
export const SIMPLEFIN_REMOVE_CONFIRM = {
  message: "Remove SimpleFIN connection? Historical daily balances are kept.",
  action: "Remove connection",
} as const;

/** New SimpleFIN accounts that may be older ones under new ids: until a
 *  person merges them, the totals may hold both. */
export const readdedNotice = (count: number) =>
  count === 1
    ? "A new account from SimpleFIN may be one Ledgr already has. Until an admin merges them, it may be counted twice."
    : `${count} new accounts from SimpleFIN may be ones Ledgr already has. Until an admin merges them, they may be counted twice.`;

/** What to do about it, by where the notice shows. */
export const READDED_NOTICE_NEXT = {
  settings: "Merge below, or uncheck the old account if it is closed.",
  dashboard: "See Settings → Integrations.",
} as const;

/** The tax-data update check's last result in words. */
export const TAX_DATA_SYNC_RESULTS: Record<string, string> = {
  off: "Off",
  current: "Tax data is up to date",
  pending: "An update is waiting for review",
  applied: "A newer release changed nothing here",
  "needs-newer-ledgr": "A newer release needs a newer Ledgr",
  invalid: "A newer release failed its checks and wasn't offered",
  "rate-limited": "GitHub asked to slow down — trying again tomorrow",
  error: "The check failed — trying again tomorrow",
};
