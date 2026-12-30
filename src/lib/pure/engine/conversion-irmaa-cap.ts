/** A Roth conversion's room under the next IRMAA cliff. */
import { roundToCents } from "../../utils/math";
import {
  getNextIrmaaCliff,
  type IrmaaBracket,
} from "../../config/irmaa-tables";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { medicareShareOfYear } from "@/lib/pure/household/medicare";
import { yearMagi } from "@/lib/pure/tax/year-income";
import {
  conversionIncome,
  largestConversion,
  type ConversionYear,
} from "./conversion-income";
import { returnPeople } from "./return-people";

/** Whether anyone on the return is on Medicare in the premium year that reads `year`'s
 *  MAGI, two years on (42 USC 1395r(i)(4)(B)(i)): only an enrollee pays IRMAA, so without one a
 *  conversion can't raise a premium. An input with no people never gets here (`primaryPerson`). */
export function premiumYearHasEnrollee(
  input: Parameters<typeof returnPeople>[0],
  year: number,
): boolean {
  return returnPeople(input).some((p) => medicareShareOfYear(p, year + 2) > 0);
}

/** What the cap reads: its terms when on (`irmaaCapTerms`) and the return's status. */
type CapInput = {
  irmaa?: { brackets: Record<string, IrmaaBracket[]>; year: ConversionYear };
  filingStatus?: ReturnFilingStatus | null;
};

/** `conversion` under the IRMAA cap, when on: cut to the largest conversion whose MAGI (itself, the
 *  gains its tax sale realizes, `saleGainsAt`, and the benefits both make taxable) stays at or
 *  under the next cliff above the year's. */
export function irmaaConversionCap(
  { irmaa, filingStatus }: CapInput,
  conversion: number,
  saleGainsAt: (conversion: number) => number,
): number {
  if (!irmaa || !filingStatus) return conversion;
  const { year } = irmaa;
  const income = conversionIncome(year);
  const magiWithoutConversion = yearMagi({
    wages: year.wages,
    traditionalDraws: year.totalTraditionalWithdrawal,
    rothConversions: 0,
    rothTaxableGrowth: year.rothTaxableGrowth,
    realizedGains: year.brokerageGainsPortion,
    socialSecurity: { taxable: year.socialSecurity.taxable },
  });
  const nextCliff = getNextIrmaaCliff(
    magiWithoutConversion,
    filingStatus,
    irmaa.brackets,
  );
  if (nextCliff == null) return conversion;
  return largestConversion(
    conversion,
    (c) =>
      roundToCents(magiWithoutConversion + income.added(c + saleGainsAt(c))) <=
      nextCliff,
  );
}
