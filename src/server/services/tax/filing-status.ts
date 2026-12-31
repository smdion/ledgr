// This year's filing status and where it came from (the chain: lib/pure/tax/filing-status.ts;
// values and Zod: lib/config/filing-status.ts, filing-status.schema.ts): one resolver for the
// paycheck, the caps and the retirement engine.
import {
  parseReturnFilingStatus,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import {
  householdFilingStatus,
  type FilingStatusSource,
} from "@/lib/pure/tax/filing-status";

/** The household setting, else the active Retirement Profile's own status,
 *  else none (the cautious fallback and the ask). `profileStatus` is the
 *  profile's as stored: null is Auto (the plan stops on a value that isn't a status). */
export function thisYearFilingStatus(
  appSettings: readonly { key: string; value: unknown }[],
  profileStatus: string | null | undefined,
): { status: ReturnFilingStatus | null; source: FilingStatusSource | null } {
  const household = householdFilingStatus(appSettings);
  if (household) return household;
  const profile = parseReturnFilingStatus(profileStatus);
  return profile
    ? { status: profile, source: "retirementProfile" }
    : { status: null, source: null };
}
