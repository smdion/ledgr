// What a projection run did that the household should know: facts the engine emits and
// display-labels/projection-notes.ts words.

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
  | { kind: "contributions-all-zero" };

/** A run's or a year's note: the engine's own reason, or a sentence the input's builder wrote. */
export type ProjectionNote = string | ProjectionReason;
