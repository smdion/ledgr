// Why the relocation tool reads a scenario differently from what was typed: facts the resolvers
// emit and the UI words (display-labels/relocation.ts).

/** The two budgets a relocation comparison holds. */
export const RELOCATION_SIDES = ["current", "relocation"] as const;
export type RelocationSide = (typeof RELOCATION_SIDES)[number];

/** Why a move doesn't work: its plan fails, or a purchase or the living costs after it draw locked
 *  retirement money, with a penalty that staying doesn't pay. */
export type MoveProblem =
  | "plan-fails"
  | "purchase-draws-locked-money"
  | "living-costs-draw-locked-money";

/** Why a year adjustment can't be spent. */
export const YEAR_ADJUSTMENT_GAPS = [
  "profile-gone",
  "no-column",
  "negative-amount",
] as const;
export type YearAdjustmentGap = (typeof YEAR_ADJUSTMENT_GAPS)[number];

/** Each stored large purchase field a query reads as the nearest value a save takes. */
export type LargePurchaseReadField =
  | "purchasePrice"
  | "downPaymentPercent"
  | "loanRate"
  | "loanTermYears"
  | "ongoingMonthlyCost"
  | "saleProceeds";

export type RelocationReason =
  | {
      kind: "typed-amount-below-zero";
      side: RelocationSide;
      monthly: number;
    }
  | { kind: "year-adjustment-gap"; year: number; gap: YearAdjustmentGap }
  /** The shown move's path never meets its FI target before retirement (null: no move works, so moving now). */
  | { kind: "fi-not-reached-by-retirement"; moveYear: number | null }
  /** A purchase year past the projection's last year: its net cash is in no balance. */
  | {
      kind: "large-purchase-left-out";
      names: string[];
      year: number;
      net: number;
    }
  /** A purchase dated before a move: that move doesn't buy it. */
  | {
      kind: "large-purchase-before-move";
      name: string;
      year: number;
      moveYear: number;
    }
  /** A stored purchase field outside what a save takes, read as `read`. */
  | {
      kind: "large-purchase-field-read";
      name: string;
      field: LargePurchaseReadField;
      stored: number;
      read: number;
    };

/** A scenario Relocation doesn't cover: the save refuses it, and a query shows no result. */
export type RelocationRefusal =
  /** `latestYear` is the last move year it takes. */
  | {
      kind: "move-after-retirement";
      moveYear: number;
      retirementYear: number;
      latestYear: number;
    }
  /** A purchase dated before the planned move year. */
  | {
      kind: "purchase-before-move";
      name: string;
      year: number;
      moveYear: number;
    }
  | { kind: "purchase-loan-no-term"; name: string; year: number };

/** A note the banner lists: a setting's note the server words, or a reason the page words. */
export type RelocationNote = string | RelocationReason;
