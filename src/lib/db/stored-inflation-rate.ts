/**
 * retirement_settings.annual_inflation as read: the one place a stored rate is held to the
 * engine's bounds. A save refuses a rate outside them; an old row or a restore can still hold
 * one. Every calculation downstream takes the held rate.
 */
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { MAX_INFLATION_RATE, MIN_INFLATION_RATE } from "@/lib/constants";
import { clampInflationRate } from "@/lib/pure/simulation/inflation-rate";
import { formatPercent } from "@/lib/utils/percent";

/** A settings row as read. `inflationHeld` is there only when the stored rate was outside the
 *  bounds: the rate as stored, for the fields that edit it, and the note that names it. */
export type HeldInflation<Row> = Row & {
  inflationHeld?: { stored: string; notes: string[] };
};

/** The row with its inflation rate held; no row stays none. A rate inside the bounds keeps its
 *  stored text. */
export function readStoredInflation<Row extends { annualInflation: string }>(
  row: Row | undefined,
): HeldInflation<Row> | undefined {
  if (!row) return undefined;
  const stored = Number(row.annualInflation);
  const held = clampInflationRate(stored);
  if (Object.is(held, stored)) return row;
  return {
    ...row,
    annualInflation: String(held),
    inflationHeld: {
      stored: row.annualInflation,
      notes: [
        `The saved inflation rate of ${formatPercent(stored, 2)} is outside ${formatPercent(MIN_INFLATION_RATE)} to ${formatPercent(MAX_INFLATION_RATE)}, so the projection uses ${formatPercent(held)}. Set it again in ${RETIREMENT_PROFILE_PLACE}.`,
      ],
    },
  };
}
