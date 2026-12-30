/** IRMAA: checks if MAGI crosses a Medicare surcharge cliff (age 65+). */
import {
  getIrmaaCost,
  getNextIrmaaCliff,
  type IrmaaBracket,
} from "../../config/irmaa-tables";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import type { ProjectionReason } from "../../config/projection-notes";
import { roundToCents } from "../../utils/math";

export interface IrmaaInput {
  filingStatus: ReturnFilingStatus | null | undefined;
  /** Whether anyone on the return has a month to pay the surcharge for. */
  anyPayer: boolean;
  /** MAGI for IRMAA: year N reads tax year N−2's, or year N's own until recorded. */
  projectedMagi: number;
  /** The tax year `projectedMagi` is from (the warning names it). */
  magiTaxYear: number;
  /** The Roth conversion inside `projectedMagi`'s year (the cliff warning's). */
  rothConversionAmount: number;
  /** IRMAA brackets grown to year N's vintage (this year's surcharge schedule); a different
   *  vintage than `RothConversionInput.irmaa`'s, see that docblock. */
  irmaaBrackets: Record<string, IrmaaBracket[]>;
}

interface IrmaaResult {
  irmaaCost: number;
  warnings: ProjectionReason[];
}

/** Check if projected MAGI crosses an IRMAA cliff (Medicare surcharge).
 *  Reports cost and warns if Roth conversion pushed MAGI over a cliff. */
export function checkIrmaa(input: IrmaaInput): IrmaaResult {
  const {
    filingStatus,
    anyPayer,
    projectedMagi,
    magiTaxYear,
    rothConversionAmount,
    irmaaBrackets,
  } = input;

  const warnings: ProjectionReason[] = [];

  // Computed for anyone who pays it (awareness only caps conversions).
  if (!filingStatus || !anyPayer) {
    return { irmaaCost: 0, warnings };
  }

  const irmaaCost = getIrmaaCost(projectedMagi, filingStatus, irmaaBrackets);

  // What the conversion added, when it pushed MAGI over a cliff. It's the one in the earlier year
  // the MAGI was read from: a MAGI read from this year's own income holds no conversion.
  if (rothConversionAmount > 0 && irmaaCost > 0) {
    const magiWithoutConversion = projectedMagi - rothConversionAmount;
    const irmaaCostWithout = getIrmaaCost(
      magiWithoutConversion,
      filingStatus,
      irmaaBrackets,
    );
    if (irmaaCostWithout < irmaaCost) {
      const nextCliff = getNextIrmaaCliff(
        magiWithoutConversion,
        filingStatus,
        irmaaBrackets,
      );
      if (
        nextCliff != null &&
        Math.max(0, nextCliff - magiWithoutConversion) < rothConversionAmount
      )
        warnings.push({
          kind: "irmaa-conversion-over-cliff",
          magiYear: magiTaxYear,
          conversion: rothConversionAmount,
          cliff: nextCliff,
          surcharge: roundToCents(irmaaCost - irmaaCostWithout),
        });
    }
  }

  return { irmaaCost, warnings };
}
