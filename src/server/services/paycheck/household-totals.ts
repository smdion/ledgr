import type * as schema from "@/lib/db/schema";
import { paysMedical, isRothIncomeLimited } from "@/lib/config/account-types";
import { hsaCashBuffers } from "@/lib/pure/accounts/cash-positions";
import type { CapPassed } from "@/lib/pure/contributions/contribution-caps";
import { rothIraRouteOf } from "@/lib/pure/contributions/roth-ira";
import { rothIraSummary } from "@/lib/pure/contributions/roth-ira-summary";
import {
  type computeAnnualEarnings,
  sumHouseholdIncome,
} from "@/lib/pure/household/household-income";
import { sumBy } from "@/lib/utils/math";
import type { IraDeductionRow } from "@/lib/pure/tax/ira-deduction";
import type { loadCapHousehold } from "@/server/services/contributions/cap-household";
import type { ContribRowWithActiveFields } from "@/server/services/contributions/profile";
import { householdReturnTax } from "@/server/services/paycheck/household-return";

/** The most a person's rows of one limit can put in over the year: the money in, and the most still
 *  to come; null with no bound. */
function yearRoomOf(rows: readonly CapPassed[]): number | null {
  const caps = rows.flatMap((c) => c.cap ?? []);
  const most = caps[0]?.maxEmployee ?? null;
  return most === null ? null : most + sumBy(caps, (cap) => cap.moneyIn);
}

export function householdTotals(
  results: {
    person: typeof schema.people.$inferSelect;
    earnings: ReturnType<typeof computeAnnualEarnings> | null;
    rawContribs: (ContribRowWithActiveFields & CapPassed)[];
  }[],
  capHousehold: Awaited<ReturnType<typeof loadCapHousehold>>,
  contributions: readonly IraDeductionRow[],
  allBrackets: (typeof schema.taxBrackets.$inferSelect)[],
  limitsMap: Map<string, number>,
  limitsRecord: Record<string, number>,
  years: { pricedYear: number; asOfYear: number },
  priced: Set<typeof schema.taxBrackets.$inferSelect>,
) {
  // Household income and this year's return (household-return.ts): federal
  // tax on combined income, FICA per person, Additional Medicare on combined
  // Medicare wages above the threshold. Earners = everyone with pay this year.
  const earners = results.filter((r) => r.earnings);
  const householdIncome =
    earners.length > 0
      ? sumHouseholdIncome(earners.map((r) => r.earnings!))
      : null;
  // The return's filing status, the one the caps use (loadCapHousehold), never a W-4
  // on its own: a W-4 status is a withholding choice (married couples often pick Single).
  const householdFilingStatus = capHousehold.filingStatus || null;
  const householdTax =
    earners.length > 0 && householdFilingStatus
      ? householdReturnTax(
          results,
          capHousehold,
          contributions,
          allBrackets,
          limitsMap,
          limitsRecord,
          years,
          priced,
        )
      : null;

  const rothIra = rothIraSummary({
    // No one with a job → no Roth IRA view, as before.
    filingStatus: earners.length > 0 ? householdFilingStatus : null,
    pricedYear: years.pricedYear,
    limits: limitsRecord,
    people: results.map((r) => ({
      personId: r.person.id,
      spouseId: r.person.spousePersonId,
      name: r.person.name,
      birthYear: Number(r.person.dateOfBirth.slice(0, 4)),
      earnings: r.earnings,
      jobAccountTypes: r.rawContribs
        .filter((c) => c.jobId !== null)
        .map((c) => c.accountType),
      iraRoom: yearRoomOf(
        r.rawContribs.filter((c) => isRothIncomeLimited(c.accountType)),
      ),
      rothRoute: rothIraRouteOf(r.rawContribs),
    })),
  });

  // Default cash to keep in each person's HSA: the year's HDHP minimum
  // deductible for their coverage (from their HSA contribution account).
  const hsaBuffers = hsaCashBuffers({
    limits: limitsRecord,
    people: results.map((r) => ({
      personId: r.person.id,
      hsaCoverageType:
        r.rawContribs.find(
          (c) => paysMedical(c.accountType) && c.hsaCoverageType,
        )?.hsaCoverageType ?? null,
    })),
  });

  return {
    householdIncome,
    householdFilingStatus,
    householdTax,
    rothIra,
    hsaBuffers,
  };
}
