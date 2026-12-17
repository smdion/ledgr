// This year's filing status and where it came from (the chain: lib/pure/tax/filing-status.ts;
// values and Zod: lib/config/filing-status.ts, filing-status.schema.ts): one resolver for the
// paycheck, the caps and the retirement engine.
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import {
  householdFilingStatus,
  readProfileFilingStatus,
  type FilingStatusSource,
} from "@/lib/pure/tax/filing-status";
import { type SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import type { DbOrTx } from "@/lib/db";

/** The household setting, else the active Retirement Profile's own status,
 *  else none (the cautious fallback and the ask). */
export async function thisYearFilingStatus(
  _db: DbOrTx,
  args: {
    appSettings: readonly { key: string; value: unknown }[];
    /** The active Retirement Profile's as stored (null = Auto / none; a
     *  value this version doesn't know reads as Auto: readProfileFilingStatus). */
    profileStatus: string | null | undefined;
    people: readonly { id: number; isPrimaryUser: boolean }[];
    asOf: Date;
    salaryProfileActiveMap?: SalaryProfileActiveMap;
  },
): Promise<{
  status: ReturnFilingStatus | null;
  source: FilingStatusSource | null;
}> {
  const household = householdFilingStatus(args.appSettings);
  if (household) return household;
  const profile = readProfileFilingStatus(args.profileStatus ?? null).value;
  return profile
    ? { status: profile, source: "retirementProfile" }
    : { status: null, source: null };
}
