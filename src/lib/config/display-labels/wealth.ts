// Wealth progress labels: the wealth score's tiers and milestone statuses.

import { WEALTH_TIER_PAW_MIN, WEALTH_TIER_UAW_MAX } from "@/lib/constants";

// ---------------------------------------------------------------------------
// Wealth score tier labels (shared by MetricsRow + Financial Checkup)
// ---------------------------------------------------------------------------

type WealthTier = "paw" | "aaw" | "uaw";

/** Derive the wealth tier and display label from a wealth-formula score
 *  (net worth ÷ expected net worth). PAW at 2× or more, UAW at ½ or less,
 *  AAW in between — The Millionaire Next Door's bands. */
export function wealthScoreTier(aawScore: number): {
  tier: WealthTier;
  label: string;
  shortLabel: string;
} {
  if (aawScore >= WEALTH_TIER_PAW_MIN) {
    return {
      tier: "paw",
      label: "PAW — Prodigious Accumulator",
      shortLabel: "PAW — Prodigious",
    };
  }
  if (aawScore > WEALTH_TIER_UAW_MAX) {
    return {
      tier: "aaw",
      label: "AAW — Average Accumulator",
      shortLabel: "AAW — Average",
    };
  }
  return {
    tier: "uaw",
    label: "UAW — Under Accumulator",
    shortLabel: "UAW — Under",
  };
}

/** Beside a finalized year's FI target when none was recorded at finalize. */
export const FI_TARGET_NOT_RECORDED_LABEL =
  "Today's target: not recorded at finalize";

// ---------------------------------------------------------------------------
// Milestone statuses (Milestones page)
// ---------------------------------------------------------------------------

export const MILESTONE_STATUS_LABELS: Record<
  "reached" | "onTrack" | "behind" | "unknown" | "covered",
  string
> = {
  reached: "Reached",
  onTrack: "On track",
  behind: "Behind",
  unknown: "Not enough data",
  covered: "Covered by Social Security",
};

/** The Housing and paid-off home milestones' headline when no mortgage is owed. */
export const NO_MORTGAGE_OWED_HEADLINE = {
  paidOff: "Mortgage paid off",
  none: "No mortgage on file",
} as const;

/** Why there is no FI target: Social Security covers the Retirement budget,
 *  or the inputs aren't there. */
export const FI_TARGET_LABELS = {
  covered: "Social Security covers the Retirement budget",
  unknown: "Set a budget and withdrawal rate to get an FI number",
} as const;

/** Relocation's note when Social Security covers one arm's spending. */
export const RELOCATION_COVERED_ARM = {
  target: "covered by Social Security",
  note: "Social Security covers that Retirement budget, so it counts as $0 in the added nest egg.",
} as const;
