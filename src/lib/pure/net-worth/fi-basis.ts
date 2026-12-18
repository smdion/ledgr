/** What the FI target is built from: today's Budget over the FI rate. */
import { resolveRetirementProfileIdFrom } from "@/lib/pure/household/retirement-profile";
import { profileFiRate } from "./net-worth";

/** The same for every year-end row. */
export type FiBasis = {
  annualExpenses: number;
  withdrawalRate: number;
  withdrawalRateIsDefault: boolean;
};

/** The active Retirement Profile's FI rate. */
export function fiWithdrawalRate(
  settings: { key: string; value: unknown }[],
  retirementProfileRows: { id: number; fiRate: string | null }[],
): { withdrawalRate: number; withdrawalRateIsDefault: boolean } {
  const activeProfileId = resolveRetirementProfileIdFrom(
    settings,
    retirementProfileRows,
  );
  const fiRate = profileFiRate(
    retirementProfileRows.find((p) => p.id === activeProfileId),
  );
  return {
    withdrawalRate: fiRate.rate,
    withdrawalRateIsDefault: fiRate.isDefault,
  };
}
