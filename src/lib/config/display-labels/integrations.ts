// Integrations labels: what Settings → Integrations says about its connections' checks.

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
