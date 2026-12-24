// The penalty an early withdrawal pays, by account type: one rate for the engine and every screen.
import { nonMedicalPenaltyRate } from "@/lib/config/account-types";
import { EARLY_WITHDRAWAL_PENALTY_RATE } from "@/lib/constants";

/** The type's own non-medical rate where it has one (HSA, IRC §223(f)(4)), else IRC §72(t)'s. */
export function earlyWithdrawalPenaltyRate(category: string): number {
  return nonMedicalPenaltyRate(category) ?? EARLY_WITHDRAWAL_PENALTY_RATE;
}
