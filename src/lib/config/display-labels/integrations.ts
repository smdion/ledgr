// Integrations labels: what Settings → Integrations says about its connections' checks, and its
// credential forms' fields.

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

/** SimpleFIN's Remove confirm: the question and the action's words. */
export const SIMPLEFIN_REMOVE_CONFIRM = {
  message: "Remove SimpleFIN connection? Historical daily balances are kept.",
  action: "Remove connection",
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
