// What a contribution's IRS limit says when it can't be sized. Outside the shared index: only the
// pages that show a contribution's limit load it.

/** The limit figure when the year's tax data lacks it (an account type with no limit says so). */
export const LIMIT_MISSING_LABEL = "Limit missing";

/** Where an admin adds a limit, as text names the place. A literal, so a page that reads no note drops
 *  it (as RETIREMENT_PROFILE_PLACE); irs-limit-notes.test.ts holds it to the Settings labels. */
export const IRS_LIMITS_PLACE = "Settings → Reference Data → IRS Limits";

/** What a contribution needs before its IRS limit can be sized, by the cap pass's reason. */
export const LIMIT_NOT_SIZED: Partial<Record<string, string>> = {
  "no-owner": "IRS limits are per person — choose who owns this account.",
  "no-coverage":
    "Choose the HSA coverage (self-only or family) — sized at the self-only limit until then.",
  "no-limit-data": `The year's tax data lacks this IRS limit, so the contribution isn't held to it. An admin can add the limit in ${IRS_LIMITS_PLACE}.`,
};
