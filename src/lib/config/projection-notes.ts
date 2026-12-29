// What a projection run did that the household should know: facts the engine emits and
// display-labels/projection-notes.ts words.
import type { AccountCategory } from "@/lib/config/account-types";

export type ProjectionReason =
  /** Money below $0 that the account's own kind couldn't cover: it counts as $0. */
  | { kind: "part-below-zero"; name: string; amount: number }
  /** An account whose stored owner isn't among the household's people. */
  | { kind: "owner-unknown"; account: string }
  /** Percentage withdrawals chosen with no splits saved. */
  | { kind: "withdrawal-splits-missing" }
  /** Saved settings from before the Roth bracket overlay had a switch. */
  | { kind: "bracket-overlay-unset" }
  | { kind: "retired-from-the-start"; retirementYear: number }
  | {
      kind: "retirement-past-the-end";
      retirementYear: number;
      projectionEndYear: number;
    }
  /** A pay raise below -100%, read as -100%. */
  | {
      kind: "salary-growth-clamped";
      whose: "household" | "person";
      rate: number;
    }
  | { kind: "inflation-clamped"; rate: number; read: number }
  | { kind: "spending-raise-clamped"; read: number }
  | { kind: "return-rates-missing" }
  | { kind: "contributions-all-zero" }
  | { kind: "account-order-missing" }
  /** A household's cap on Roth or Traditional saving: the rest goes to the account's other side. */
  | {
      kind: "contribution-tax-type-cap";
      capped: "roth" | "traditional";
      cap: number;
      shifted: number;
      category: AccountCategory;
    }
  /** An account's own cap, under its IRS limit. */
  | {
      kind: "contribution-capped";
      category: AccountCategory;
      cap: number;
      irsLimit: number;
    }
  /** A percentage split over the account's limit, whichever binds. */
  | {
      kind: "contribution-split-over";
      category: AccountCategory;
      over: number;
      by: "account-cap" | "irs-limit";
      limit: number;
    }
  /** Contributions `over` an IRS limit, before any income tax on them, by owner (null: a joint
   *  one); what the tax leaves goes to brokerage. */
  | {
      kind: "contributions-over-irs-limit";
      category: AccountCategory;
      owners: (string | null)[];
      over: number;
    }
  /** Contributions `over` the household's own cap on the account, before any income tax on them;
   *  what the tax leaves goes to brokerage. */
  | {
      kind: "contributions-over-account-cap";
      category: AccountCategory;
      cap: number;
      over: number;
    }
  /** Pay in a working year with no paycheck to figure its take-home from (no name: the household's). */
  | { kind: "paycheck-missing"; year: number; person: string | undefined }
  /** Bank-paid and Portfolio saving a working year's pay doesn't cover. */
  | { kind: "saving-skipped"; year: number; amount: number }
  | { kind: "brokerage-goal-short"; goal: string; partFunded: boolean }
  /** Need the household's Traditional cap held back and the account's Roth side couldn't pay. */
  | { kind: "traditional-cap-unmet"; unmet: number; category: AccountCategory }
  /** An account's own withdrawal cap; `remaining` is drawn from the next account. */
  | {
      kind: "withdrawal-capped";
      category: AccountCategory;
      cap: number;
      remaining: number;
    }
  /** Drawn past the bracket target, because the other accounts couldn't cover the year. */
  | { kind: "past-bracket-target"; amount: number }
  /** Percentage splits a year can't read as they stand: below 0%, all 0%, or off 100%. */
  | { kind: "withdrawal-splits-below-zero"; of: AccountCategory[] }
  | { kind: "withdrawal-splits-all-zero" }
  | { kind: "withdrawal-splits-off-100"; sum: number }
  /** A draw no account could give (no side: the account type has one). */
  | {
      kind: "draw-unallocated";
      amount: number;
      category: AccountCategory;
      side: "traditional" | "roth" | undefined;
    }
  /** An RMD the household's Retirement accounts can't pay, with its excise tax estimate. */
  | {
      kind: "rmd-short";
      required: number;
      met: number;
      shortfall: number;
      penalty: number;
    }
  /** The same for one person's own RMD. */
  | {
      kind: "person-rmd-short";
      person: string;
      required: number;
      met: number;
      shortfall: number;
      penalty: number;
    }
  | { kind: "rmd-owner-missing" }
  /** A Roth conversion that moved its year's MAGI over a cliff, and the surcharge it added. */
  | {
      kind: "irmaa-conversion-over-cliff";
      magiYear: number;
      conversion: number;
      cliff: number;
      surcharge: number;
    }
  /** A surcharge tier with no Part B part, so `people` off Part D are charged all of it. */
  | { kind: "irmaa-part-split-missing"; magiYear: number; people: number }
  /** A surcharge read from a working year's wages. */
  | {
      kind: "irmaa-from-working-year";
      year: number;
      surcharge: number;
      magiYear: number;
      magi: number;
    }
  /** MAGI over the ACA subsidy cliff; `brokerageCovers`: less brokerage gain would avoid it. */
  | {
      kind: "aca-subsidy-lost";
      magi: number;
      cliff: number;
      over: number;
      brokerageCovers: boolean;
    };

/** A run's or a year's note: the engine's own reason, or a sentence the input's builder wrote. */
export type ProjectionNote = string | ProjectionReason;
