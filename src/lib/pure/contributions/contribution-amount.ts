/** A contribution row's yearly dollars and its employer match terms. A
 *  stored whole percent (6 means 6%) becomes a Fraction once, here.
 *  Imports by path: the migrator bundles this file (v0128-held-match.ts). */
import type {
  ContributionMethod,
  EmployerMatchType,
} from "../../config/enum-values";
import { assertNever } from "../../utils/assert-never";
import { storedCeiling, type Ceiling } from "../../utils/ceiling";
import { percentFromRate } from "../../utils/match-rate";
import { toNumber } from "../../utils/numbers";

/** A share as a fraction: 0.06 means 6%. */
export type Fraction = number & { readonly __unit: "fraction" };

/** A stored whole percent as a Fraction. */
export function fractionFromPercent(percent: number): Fraction {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the one conversion from a stored whole percent
  return (percent / 100) as Fraction;
}

/** A stored rate as a Fraction; null where none is stored. Read as its
 *  whole percent over 100, the double the value read gave before the rate
 *  (66.67 / 100, not 0.6667), so no figure moves by a cent. */
export function storedMatchRate(stored: unknown): Fraction | null {
  if (stored == null || stored === "") return null;
  const percent = percentFromRate(stored);
  return percent === null ? null : fractionFromPercent(parseFloat(percent));
}

/** The rate a row carries once a profile entry merges onto it: the entry's
 *  own; none when the entry has a value of its own but no rate (that value
 *  is read); else the row's. */
export function mergedMatchRate(
  row: object,
  entry: Readonly<Record<string, unknown>>,
): string | number | null {
  const rate = Object.hasOwn(entry, "employerMatchRate")
    ? entry["employerMatchRate"]
    : Object.hasOwn(entry, "employerMatchValue")
      ? null
      : "employerMatchRate" in row
        ? row.employerMatchRate
        : null;
  return typeof rate === "string" || typeof rate === "number" ? rate : null;
}

/** A row's yearly dollars. */
export function computeAnnualContribution(
  method: ContributionMethod,
  value: number,
  salary: number,
  periodsPerYear: number,
): number {
  switch (method) {
    case "percent_of_salary":
      return salary * fractionFromPercent(value);
    case "fixed_per_period":
      return value * periodsPerYear;
    case "fixed_monthly":
      return value * 12;
    case "fixed_annual":
      return value;
    default:
      return assertNever(method);
  }
}

export type EmployerMatch =
  | { readonly kind: "none" }
  | {
      readonly kind: "percent_of_contribution";
      readonly rate: Fraction;
      /** The most of pay the match applies to. */
      readonly capOfPay: Ceiling;
    }
  | { readonly kind: "flat"; readonly perYear: number };

/** A row's match terms: its rate (else its whole percent), the cap of pay a
 *  fraction (0: no cap). No type, or a rate, dollars or cap below 0: none. */
export function parseEmployerMatch(
  storedType: EmployerMatchType | null,
  value: number,
  maxMatchPercent: number,
  rate: Fraction | null = null,
): EmployerMatch {
  const type = storedType ?? "none";
  const percentRate = rate ?? fractionFromPercent(value);
  switch (type) {
    case "none":
      return { kind: "none" };
    case "percent_of_contribution":
      return percentRate < 0 || maxMatchPercent < 0
        ? { kind: "none" }
        : {
            kind: "percent_of_contribution",
            rate: percentRate,
            capOfPay: storedCeiling(maxMatchPercent),
          };
    case "dollar_match":
    case "fixed_annual":
      return value < 0 ? { kind: "none" } : { kind: "flat", perYear: value };
    default:
      return assertNever(type);
  }
}

/** A contribution row's match terms as stored. */
export type StoredMatch = {
  employerMatchType: EmployerMatchType | null;
  employerMatchValue: string | number | null;
  employerMatchRate?: string | number | null;
  employerMaxMatchPct: string | number | null;
};

/** A row's match terms, read from its stored columns. */
export function readStoredMatch(row: StoredMatch): EmployerMatch {
  return parseEmployerMatch(
    row.employerMatchType,
    toNumber(row.employerMatchValue),
    toNumber(row.employerMaxMatchPct),
    storedMatchRate(row.employerMatchRate),
  );
}

/** Whether a row's match is set but read as none: saved below 0. */
export function hasNegativeMatch(row: StoredMatch): boolean {
  return (
    (row.employerMatchType ?? "none") !== "none" &&
    readStoredMatch(row).kind === "none"
  );
}
