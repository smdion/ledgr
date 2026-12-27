// Compare Years' Looking Ahead words: what January 1 changes.
import { formatPercent } from "@/lib/utils/format";

export const YEAR_COMPARE_AHEAD_TITLE = "Looking Ahead to January 1";
export const YEAR_COMPARE_AHEAD_ROWS = {
  startOfYear: "All accounts: Start of year",
} as const;

/** Why a year's IRS limits are estimated; nothing when they are its own published ones. */
export function estimatedLimitsSay({
  year,
  storedYear,
  growthRate,
  copied,
}: {
  year: number;
  /** The stored year they are read from. */
  storedYear: number;
  /** What each indexed limit grows a year from the stored one. A fraction. */
  growthRate: number;
  /** Some were copied from an earlier year, and nobody has confirmed them. */
  copied: boolean;
}): string[] {
  const grown =
    storedYear < year
      ? `, grown ${formatPercent(growthRate, 1)} a year. An amount fixed by law doesn't grow`
      : "";
  return [
    ...(storedYear === year
      ? []
      : [
          `${year}'s IRS limits are estimated. Ledgr has none for ${year} yet, so these are ${storedYear}'s${grown}.`,
        ]),
    ...(copied
      ? [
          `Some of ${storedYear}'s IRS limits are estimated: they were copied from an earlier year. An admin can check them in Settings → Reference Data.`,
        ]
      : []),
  ];
}

/** What closing a year adds here. */
export const startingBalancesSay = (toClose: number) =>
  `Closing ${toClose} sets each account's starting balance for ${toClose + 1}.`;
