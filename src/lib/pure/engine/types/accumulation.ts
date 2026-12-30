import type { LumpSum } from "./year-overrides";
import type { TaxSplitConfig } from "./routing";

/**
 * Page-level defaults for accumulation — the "Projection Assumptions" baseline.
 * These are the values used when no year-specific override is active.
 * Every field here has a corresponding optional field in AccumulationOverride.
 */
export type AccumulationDefaults = {
  /**
   * The rate the entered retirement contributions come to, as a decimal of gross salary (0.25 =
   * 25%). It never sets what is saved: the contributions do. A typed rate caps them.
   */
  contributionRate: number;

  /**
   * Default Roth/Traditional split for 401k and IRA.
   * See TaxSplitConfig for how the fraction works.
   *
   * Example: { '401k': 1.0, ira: 1.0 } → all Roth by default
   */
  taxSplits: TaxSplitConfig;
};

/**
 * One year's accumulation override: every field optional and sticky-forward (unset fields keep
 * their prior value), applied in year order; `reset: true` reverts all fields to defaults. The
 * "by lever" and "by year" UI views edit the same array.
 */
export type AccumulationOverride = {
  year: number;

  /** The most retirement saving, as a decimal of gross salary (0 pauses it). */
  contributionRate?: number;

  /**
   * Roth fraction overrides for 401k and/or IRA.
   * Partial — only set the accounts whose split you want to change.
   */
  taxSplits?: Partial<TaxSplitConfig>;

  /**
   * One-time dollar injections for this year. NOT sticky-forward.
   * Bypasses IRS contribution limits (models rollovers, inheritances, windfalls).
   */
  lumpSums?: LumpSum[];

  /**
   * When true, ALL fields revert to AccumulationDefaults from this year onward.
   * Any other fields set in the same override are ignored when reset is true.
   */
  reset?: boolean;

  /** Optional note explaining why this override exists (shown in UI tooltip). */
  notes?: string;
};

/** One year's accumulation config: the defaults with every sticky-forward override applied. */
export type ResolvedAccumulationConfig = {
  contributionRate: number;
  /** An override set the rate (this year or earlier): only such a rate caps the year's money. */
  contributionRateSet: boolean;
  taxSplits: TaxSplitConfig;
};
