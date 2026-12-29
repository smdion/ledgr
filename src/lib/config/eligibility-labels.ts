// Words for withdrawal eligibility (EligibilityReason, lib/pure/accounts) and the early-withdrawal
// penalty.
import type {
  EligibilityReason,
  EligibilityLockedGate,
} from "@/lib/config/eligibility-reason";
import {
  HSA_NON_MEDICAL_PENALTY_AGE,
  HSA_NON_MEDICAL_PENALTY_RATE,
} from "@/lib/constants";
import { nonMedicalPenaltyRate } from "@/lib/config/account-types";
import { earlyWithdrawalPenaltyRate } from "@/lib/config/early-withdrawal-penalty-rate";
import { formatPercent } from "@/lib/utils/percent";

/** The rules for reaching money before 59½ that Ledgr leaves out: a "not covered" line on the
 *  Retirement page, and beside a penalty they could lower. */
export const EARLY_ACCESS_NOT_COVERED =
  "Roth conversion ladders, 72(t) payments and the five-year clocks: Ledgr counts money converted to a Roth account (a backdoor Roth included) as locked until 59½. If you plan to use one of these, the penalty shown can be too high.";

/** How Ledgr treats an HSA withdrawal: the one sentence every screen shows, and a line in the
 *  list of what the plan leaves out (docs/CALCULATIONS.md RET-23). */
export const HSA_DRAW_TREATMENT = `HSA withdrawals after the year the owner turns ${HSA_NON_MEDICAL_PENALTY_AGE} are assumed to pay medical costs, so they aren't taxed. Before that, an HSA is drawn last, and taxed as income plus a ${formatPercent(HSA_NON_MEDICAL_PENALTY_RATE)} penalty.`;

/** What a locked account waits for, by gate. */
const LOCKED_UNTIL: Record<EligibilityLockedGate, string> = {
  age_59_half: "Locked until age 59½",
  rule_of_55_or_age: "Locked until Rule of 55 or age 59½",
  rule_of_55_unavailable:
    "Locked until age 59½ — Rule of 55 marked unavailable for forecasting",
  hsa_age_65:
    "Locked through the year of age 65 — non-medical withdrawal penalty",
};

/** A Roth row's draw this year, in `money`'s dollars: its basis and growth,
 *  the growth flagged taxable when the engine counts it as income;
 *  `uncertain` marks an estimated basis. */
export function describeRothDraw(
  drawn: { basis: number; growth: number; taxableGrowth: number },
  uncertain: boolean,
  money: (amount: number) => string,
): string {
  const flag = uncertain ? " (est.)" : "";
  const basis = `basis ${money(drawn.basis)}`;
  if (drawn.growth <= 0.01) return `${basis} drawn${flag}`;
  const tax = drawn.taxableGrowth > 0.01 ? ", growth taxable (under 59½)" : "";
  return `${basis} + growth ${money(drawn.growth)} drawn${tax}${flag}`;
}

/** An account's penalized draw this year, in `money`'s dollars: its rate and age are its type's
 *  (10% before 59½; an HSA's non-medical 20% through the year of 65). */
export function describePenalizedDraw(
  category: string,
  penalized: { amount: number; cost: number },
  money: (amount: number) => string,
): string {
  const rate = formatPercent(earlyWithdrawalPenaltyRate(category));
  const age =
    nonMedicalPenaltyRate(category) === null
      ? "before 59½"
      : "through the year of age 65";
  return `${money(penalized.amount)} drawn while locked: ${money(penalized.cost)} penalty (${rate} ${age})`;
}

/** The words for an account's withdrawal eligibility this year, its dollars
 *  written by `money` (the caller's nominal or real dollars). */
export function describeEligibility(
  reason: EligibilityReason,
  money: (amount: number) => string,
): string {
  switch (reason.kind) {
    case "no_owner":
      return "No individual eligibility rule (joint account)";
    case "always_available":
      return "Always accessible — no age or employer restriction";
    case "age_reached":
      return reason.gate === "hsa_age_65"
        ? "Eligible — past the year of age 65"
        : "Eligible — age 59½ or older";
    case "rule_of_55":
      return reason.separationYear != null
        ? `Eligible — Rule of 55 met (separated ${reason.separationYear})`
        : "Eligible — Rule of 55 met";
    case "basis_remaining":
      return `Eligible — ${money(reason.basis)} of its own contributions, always penalty-free`;
    case "basis_partial":
      return `Partially eligible — ${money(reason.basis)} of its own contributions penalty-free, ${money(reason.lockedAmount)} of growth and converted money locked until 59½`;
    case "no_basis":
      return "Locked until age 59½ — none of its own contributions left";
    case "locked":
      return `${LOCKED_UNTIL[reason.gate]} (currently ${reason.currentAge})`;
  }
}

/** The note on a Roth part holding money with no basis entered: its basis counts as $0. */
export function missingRothBasisNote(name: string): string {
  return `${name} has no Roth basis entered, so its basis counts as $0 and early draws from it count as taxed, penalized earnings. Enter its basis on the Tax Buckets page.`;
}
