// This year's filing status and where it came from (the chain: lib/pure/tax/filing-status.ts;
// values and Zod: lib/config/filing-status.ts, filing-status.schema.ts): one resolver for the
// paycheck, the caps and the retirement engine.
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import {
  householdFilingStatus,
  readProfileFilingStatus,
  type FilingStatusSource,
} from "@/lib/pure/tax/filing-status";

/** The household setting, else the active Retirement Profile's own status,
 *  else none (the cautious fallback and the ask). `profileStatus` is the
 *  profile's as stored: null (Auto) or a value this version doesn't know reads as Auto. */
export function thisYearFilingStatus(
  appSettings: readonly { key: string; value: unknown }[],
  profileStatus: string | null | undefined,
): { status: ReturnFilingStatus | null; source: FilingStatusSource | null } {
  const household = householdFilingStatus(appSettings);
  if (household) return household;
  const profile = readProfileFilingStatus(profileStatus ?? null).value;
  return profile
    ? { status: profile, source: "retirementProfile" }
    : { status: null, source: null };
}
