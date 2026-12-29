// What a contribution's IRS limit says when it can't be sized. Outside the shared index: only the
// pages that show a contribution's limit load it.

/** What a contribution needs before its IRS limit can be sized, by the cap pass's reason. */
export const LIMIT_NOT_SIZED: Partial<Record<string, string>> = {
  "no-owner": "IRS limits are per person — choose who owns this account.",
  "no-coverage":
    "Choose the HSA coverage (self-only or family) — sized at the self-only limit until then.",
};
