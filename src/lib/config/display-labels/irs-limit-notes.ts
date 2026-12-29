// What a contribution's IRS limit says when it can't be sized, or when Medicare lowers it. Outside
// the shared index: only the pages that show a contribution's limit, and the cap pass, load it.

/** The limit figure when the year's tax data lacks it (an account type with no limit says so). */
export const LIMIT_MISSING_LABEL = "Limit missing";

/** Where an admin adds a limit, as text names the place. A literal, so a page that reads no note drops
 *  it (as RETIREMENT_PROFILE_PLACE); irs-limit-notes.test.ts holds it to the Settings labels. */
export const IRS_LIMITS_PLACE = "Settings → Reference Data → IRS Limits";

/** Why someone's HSA limit is lower than the year's, beside the limit and in a refused save. Worded
 *  here, not with the page formatters: the engine's cap pass reads this file. */
export function medicareLimitNote(start: {
  year: number;
  month: number;
}): string {
  const month = new Date(Date.UTC(start.year, start.month - 1)).toLocaleString(
    "en-US",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
  return `With Medicare from ${month}, this limit is lower: no money can go into an HSA for the months from then on. Ledgr uses the month someone turns 65 unless Settings → People has another.`;
}

/** What a contribution needs before its IRS limit can be sized, by the cap pass's reason. */
export const LIMIT_NOT_SIZED: Partial<Record<string, string>> = {
  "no-owner": "IRS limits are per person — choose who owns this account.",
  "no-coverage":
    "Choose the HSA coverage (self-only or family) — sized at the self-only limit until then.",
  "no-limit-data": `The year's tax data lacks this IRS limit, so the contribution isn't held to it. An admin can add the limit in ${IRS_LIMITS_PLACE}.`,
};
