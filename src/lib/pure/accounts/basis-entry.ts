/**
 * A Roth basis row as a form edits it, and what a save sends: only the
 * fields the user changed, so a stored figure they didn't touch (one below
 * zero included) stays as stored.
 */
import type { BasisBelowZero } from "@/lib/pure/accounts/stored-roth-basis";

/** A basis row's two fields as form text. */
export type BasisEntry = {
  contributionBasis: string;
  conversionBasis: string;
};

/** A read basis row as form text, a figure below zero as it is stored;
 *  a row nobody recorded reads as blanks, never zeros. */
export function basisEntryOf(
  row: {
    contributionBasis: number;
    conversionBasis: number;
    belowZero?: BasisBelowZero;
    recorded?: boolean;
  } | null,
): BasisEntry {
  if (!row || row.recorded === false)
    return { contributionBasis: "", conversionBasis: "" };
  return {
    contributionBasis: String(
      row.belowZero?.contributionBasis ?? row.contributionBasis,
    ),
    conversionBasis: String(
      row.belowZero?.conversionBasis ?? row.conversionBasis,
    ),
  };
}

/** The fields a save sends for one row: each changed from `loaded`, or every
 *  field for a row not stored yet (`loaded` null), and none while it is all blank. */
export function enteredBasis(
  loaded: BasisEntry | null,
  edited: BasisEntry,
): {
  contributionBasis?: string;
  conversionBasis?: string;
} {
  if (!loaded && !edited.contributionBasis && !edited.conversionBasis)
    return {};
  const changed = (field: keyof BasisEntry) =>
    loaded == null ||
    Number(edited[field] || "0") !== Number(loaded[field] || "0");
  return {
    ...(changed("contributionBasis") && {
      contributionBasis: edited.contributionBasis || "0",
    }),
    ...(changed("conversionBasis") && {
      conversionBasis: edited.conversionBasis || "0",
    }),
  };
}
