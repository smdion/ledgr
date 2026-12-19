/** What the FI target is built from: its spending over the FI rate. */
import {
  FI_SPENDING_DEFAULT,
  type FiSpendingMode,
} from "@/lib/config/fi-spending";
import { resolveRetirementProfileIdFrom } from "@/lib/pure/household/retirement-profile";
import { profileFiRate } from "./net-worth";
import {
  computeFiTarget,
  fiSpendingBasisOf,
  type FiSpending,
  type FiSpendingBasis,
} from "./fi-target";

/** The same for every year-end row. A row copies all but `spending`. */
export type FiBasis = {
  annualExpenses: number;
  fiRate: number;
  fiRateIsDefault: boolean;
  /** The active Retirement Profile's FI target spending, read once. */
  spending: FiSpending;
};

/** Today's FI figures: the basis's rate and target, and its spending's mode
 *  and notes, never its spending amounts. */
export type FiFigures = Omit<FiBasis, "spending"> & {
  fiTarget: number | null;
  fiSpendingBasis: FiSpendingBasis;
};

export function fiFigures(basis: FiBasis): FiFigures {
  return {
    annualExpenses: basis.annualExpenses,
    fiRate: basis.fiRate,
    fiRateIsDefault: basis.fiRateIsDefault,
    fiTarget: computeFiTarget(
      basis.annualExpenses,
      basis.spending,
      basis.fiRate,
    ),
    fiSpendingBasis: fiSpendingBasisOf(basis.spending),
  };
}

/** The active Retirement Profile's FI rate. */
export function activeFiRate(
  settings: { key: string; value: unknown }[],
  retirementProfileRows: { id: number; fiRate: string | null }[],
): { fiRate: number; fiRateIsDefault: boolean } {
  const activeProfileId = resolveRetirementProfileIdFrom(
    settings,
    retirementProfileRows,
  );
  const fiRate = profileFiRate(
    retirementProfileRows.find((p) => p.id === activeProfileId),
  );
  return { fiRate: fiRate.rate, fiRateIsDefault: fiRate.isDefault };
}

/** The active Retirement Profile's "FI target spending" choice; with no
 *  active profile, the default. */
export function activeFiSpendingMode(
  settings: { key: string; value: unknown }[],
  retirementProfileRows: { id: number; fiSpending: FiSpendingMode }[],
): FiSpendingMode {
  const activeProfileId = resolveRetirementProfileIdFrom(
    settings,
    retirementProfileRows,
  );
  return (
    retirementProfileRows.find((p) => p.id === activeProfileId)?.fiSpending ??
    FI_SPENDING_DEFAULT
  );
}
