/** What the FI target is built from: today's Budget over the withdrawal rate. */
import { toNumber } from "@/lib/utils/numbers";
import { DEFAULT_WITHDRAWAL_RATE } from "@/lib/constants";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import {
  resolveRetirementProfileIdFrom,
  pickProfileSettingsRow,
} from "@/lib/pure/household/retirement-profile";

/** The same for every year-end row. */
export type FiBasis = {
  annualExpenses: number;
  withdrawalRate: number;
  withdrawalRateIsDefault: boolean;
};

/** The primary person's withdrawal rate on the active retirement profile's
 *  settings row, so it agrees with what the projection uses. */
export function fiWithdrawalRate(
  settings: { key: string; value: unknown }[],
  people: { id: number; isPrimaryUser: boolean }[],
  retirementSettingsRows: {
    profileId: number | null;
    personId: number;
    withdrawalRate: string | null;
  }[],
  retirementProfileRows: { id: number }[],
): { withdrawalRate: number; withdrawalRateIsDefault: boolean } {
  const primarySettings = pickProfileSettingsRow(
    retirementSettingsRows,
    resolveRetirementProfileIdFrom(settings, retirementProfileRows),
    getPrimaryPerson(people)?.id ?? null,
  );
  return primarySettings
    ? {
        withdrawalRate: toNumber(primarySettings.withdrawalRate),
        withdrawalRateIsDefault: false,
      }
    : {
        withdrawalRate: DEFAULT_WITHDRAWAL_RATE,
        withdrawalRateIsDefault: true,
      };
}
