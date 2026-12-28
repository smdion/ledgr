/** Why an owned account's dollars are open or locked this year (`EligibilityReason`), from the
 *  facts `computeWithdrawalEligibility` found. */
import type { EarlyAccessRule } from "@/lib/config/account-types.types";
import type { EligibilityReason } from "@/lib/config/eligibility-reason";
import { HALF_CENT } from "@/lib/constants";
import { age59HalfMetAt } from "@/lib/pure/accounts/early-access";
import type { RuleOf55Status } from "@/lib/pure/accounts/account-balances.types";
import { assertNever } from "@/lib/utils/assert-never";

/** What an owned account's reason reads: its rule, its owner's age at Dec 31
 *  and this year's Rule of 55 result. */
type OwnedFacts = {
  rule: EarlyAccessRule;
  isRoth: boolean;
  currentAge: number;
  ruleOf55: RuleOf55Status | null;
  ruleOf55ForceIneligible?: boolean;
  balance: number;
};

/** The year's partition of the balance, and whether every dollar is exposed. */
type Partition = {
  penaltyFreeAmount: number;
  penaltyExposedAmount: number;
  locked: boolean;
};

/** A Roth IRA's reason before 59½: its own contributions are open, the rest locked. */
function rothIraReason(partition: Partition): EligibilityReason {
  const { penaltyFreeAmount: basis, penaltyExposedAmount } = partition;
  if (partition.locked) return { kind: "no_basis" };
  if (penaltyExposedAmount <= HALF_CENT)
    return { kind: "basis_remaining", basis };
  return { kind: "basis_partial", basis, lockedAmount: penaltyExposedAmount };
}

/** Why an owned account's dollars are or aren't penalty-free. A reason that
 *  reads the lock has none for an account holding under half a cent. */
export function ownedReason(
  facts: OwnedFacts,
  partition: Partition,
): EligibilityReason | undefined {
  const { rule, balance, currentAge } = facts;
  const age59HalfMet = age59HalfMetAt(currentAge);
  const dust = balance !== 0 && Math.abs(balance) < HALF_CENT;
  switch (rule) {
    case "ira_59_half":
      if (age59HalfMet) return { kind: "age_reached", gate: "age_59_half" };
      if (!facts.isRoth)
        return { kind: "locked", gate: "age_59_half", currentAge };
      return dust ? undefined : rothIraReason(partition);
    case "employer_plan":
      if (facts.ruleOf55?.eligible)
        return facts.ruleOf55.separationYear != null
          ? {
              kind: "rule_of_55",
              separationYear: facts.ruleOf55.separationYear,
            }
          : { kind: "rule_of_55" };
      if (age59HalfMet) return { kind: "age_reached", gate: "age_59_half" };
      return facts.ruleOf55ForceIneligible
        ? { kind: "locked", gate: "rule_of_55_unavailable", currentAge }
        : { kind: "locked", gate: "rule_of_55_or_age", currentAge };
    case "hsa_non_medical":
      if (dust) return undefined;
      return partition.locked
        ? { kind: "locked", gate: "hsa_age_65", currentAge }
        : { kind: "age_reached", gate: "hsa_age_65" };
    case "none":
      // No age or employer gate (brokerage): the whole balance stays penalty-free.
      return { kind: "always_available" };
    default:
      return assertNever(rule);
  }
}
