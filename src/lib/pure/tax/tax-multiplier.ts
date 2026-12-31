/** The stored tax multiplier's reader, kept apart from the engine so a page can import it. Imports
 *  by path: the migrator bundles this file (v0128-held-rates.ts). */
import { toNumber } from "../../utils/numbers";
import { RETIREMENT_PROFILE_PLACE } from "../../config/profile-tabs";
import { MAX_TAX_MULTIPLIER } from "../../constants";

export type Decimal = string | null | undefined;

/** The column's default, today's brackets as they are: what stored text that isn't a number reads as. */
const MISSING_TAX_MULTIPLIER = 1;

const SET_AGAIN = `An admin can set it again on ${RETIREMENT_PROFILE_PLACE}, under Taxes in Retirement.`;

/** The stored tax multiplier as the projection reads it (`value`: the stored number, null if none),
 *  held to 0 through MAX_TAX_MULTIPLIER, with a note naming a stored value outside or not a number.
 *  A save refuses both; an older or restored row can hold them. */
export function readTaxMultiplier(stored: Decimal): {
  multiplier: number;
  value: number | null;
  notes: string[];
} {
  const value = toNumber(stored);
  if (Number.isNaN(value))
    return {
      multiplier: MISSING_TAX_MULTIPLIER,
      value: null,
      notes: [
        `The saved tax multiplier isn't a number, so it's read as missing (${MISSING_TAX_MULTIPLIER}×, today's brackets). ${SET_AGAIN}`,
      ],
    };
  const multiplier = Math.min(Math.max(value, 0), MAX_TAX_MULTIPLIER);
  if (multiplier === value) return { multiplier, value, notes: [] };
  return {
    multiplier,
    value,
    notes: [
      `The saved tax multiplier (${value}×) is outside 0–${MAX_TAX_MULTIPLIER}×, read as ${multiplier}×. ${SET_AGAIN}`,
    ],
  };
}
