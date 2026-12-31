/**
 * Filing status, one chain: this year's return = household setting, else the active Retirement
 * Profile's (server/services/tax/filing-status.ts); the plan's working years = this year's;
 * retirement years = the profile's or this year's; none known: null, and Ledgr asks (no tax
 * for the year, no projection), never a guess. See lib/config/filing-status*.ts.
 */
import {
  filingRules,
  parseReturnFilingStatus,
  type ReturnFilingStatus,
  type W4FilingStatus,
} from "@/lib/config/filing-status";
import {
  SK_TAX_FILING_STATUS,
  SK_TAX_FILING_STATUS_UPGRADE,
  SK_TAX_RETURN_FILER,
} from "@/lib/constants/settings-keys";

/** Where this year's filing status came from — shown beside it. "upgradeW4":
 *  the household setting, filled from a W-4 at the upgrade and not yet confirmed. */
export type FilingStatusSource =
  "household" | "upgradeW4" | "retirementProfile";

export function taxFilingStatusSetting(
  appSettings: readonly { key: string; value: unknown }[],
): ReturnFilingStatus | null {
  return parseReturnFilingStatus(
    appSettings.find((s) => s.key === SK_TAX_FILING_STATUS)?.value,
  );
}

/** The household setting and its source; an absent or unknown marker reads as settled. */
export function householdFilingStatus(
  appSettings: readonly { key: string; value: unknown }[],
): { status: ReturnFilingStatus; source: "household" | "upgradeW4" } | null {
  const status = taxFilingStatusSetting(appSettings);
  if (!status) return null;
  const marker = appSettings.find(
    (s) => s.key === SK_TAX_FILING_STATUS_UPGRADE,
  )?.value;
  return { status, source: marker === "fromW4" ? "upgradeW4" : "household" };
}

/** The stored filer of a one-person return (SK_TAX_RETURN_FILER); null when unset or not an id. */
export function returnFilerSetting(
  appSettings: readonly { key: string; value: unknown }[],
): number | null {
  const id = appSettings.find((s) => s.key === SK_TAX_RETURN_FILER)?.value;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

/** The W-4 Step 1(c) box for the household's stated status, for a new job's W-4 ("Married
 *  filing jointly or Qualifying surviving spouse" for QSS); null when none is stated. */
export function w4BoxSetting(
  appSettings: readonly { key: string; value: unknown }[],
): W4FilingStatus | null {
  const status = taxFilingStatusSetting(appSettings);
  return status ? filingRules(status).survivorRow : null;
}

/** Working years' filing status in the plan: this year's, as the status the projection's years
 *  file as (a surviving spouse's QSS ends after two years: Single). null: none set, so no
 *  projection runs. */
export const workingYearsFilingStatus = (
  thisYear: ReturnFilingStatus | null,
): ReturnFilingStatus | null =>
  thisYear && filingRules(thisYear).projectionStatus;

/** Retirement years' filing status: the profile's, as the projection's years file; else ("Auto")
 *  the working years'. */
export const retirementFilingStatus = (
  profileStatus: ReturnFilingStatus | null | undefined,
  thisYear: ReturnFilingStatus | null,
): ReturnFilingStatus | null =>
  workingYearsFilingStatus(profileStatus ?? thisYear);

/** A Retirement Profile's stored status, null meaning Auto. The column has
 *  no CHECK and a restore copies rows as they are, so any other value reads
 *  as Auto too, with the note that names it (it stays stored). */
export function readProfileFilingStatus(stored: string | null): {
  value: ReturnFilingStatus | null;
  notes: string[];
} {
  const value = parseReturnFilingStatus(stored);
  if (value || stored === null) return { value, notes: [] };
  return {
    value: null,
    notes: [
      `The Retirement Profile's saved filing status "${stored}" isn't one this version knows, so the projection uses Auto (this year's status). Update Ledgr, or an admin can pick a filing status.`,
    ],
  };
}
