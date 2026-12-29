/**
 * Which dollars of an account are open this year, and which are locked by an early-withdrawal
 * rule. The Projection and Tax Buckets read the same slices. `penaltyFree` and `taxFree` are
 * separate: the Rule of 55 opens a Traditional 401(k), which is still taxed.
 */
import {
  HSA_NON_MEDICAL_PENALTY_AGE,
  HSA_NON_MEDICAL_PENALTY_RATE,
} from "@/lib/constants";
import { AGE_RULES } from "@/lib/config/age-rules";
import type { EarlyAccessRule } from "@/lib/config/account-types.types";
import { assertNever } from "@/lib/utils/assert-never";
import { formatPercent } from "@/lib/utils/percent";
import { roundToCents, sumBy } from "@/lib/utils/math";

export type EarlyAccessSlice = {
  label: string;
  amount: number;
  penaltyFree: boolean;
  taxFree: boolean;
};

/** The open dollars of an account's slices. Shared with the Tax Buckets UI. */
export function openAmount(slices: readonly EarlyAccessSlice[]): number {
  return roundToCents(
    sumBy(
      slices.filter((s) => s.penaltyFree),
      (s) => s.amount,
    ),
  );
}

/** Brokerage: always accessible without penalty (no age/employer gate at
 *  all); only the gain portion is taxable. */
export function computeBrokerageAccess(
  balance: number,
  costBasis: number,
): EarlyAccessSlice[] {
  const basis = Math.min(costBasis, balance);
  const growth = balance - basis;
  return [
    { label: "Cost basis", amount: basis, penaltyFree: true, taxFree: true },
    { label: "Growth", amount: growth, penaltyFree: true, taxFree: false },
  ];
}

/** Traditional IRA: open from 59½, always taxable as ordinary income. The Rule of 55 never
 *  opens an IRA (IRC § 72(t)(3)(A)). */
export function computeTraditionalIraAccess(
  balance: number,
  age59HalfMet: boolean,
): EarlyAccessSlice[] {
  return [
    {
      label: "Traditional IRA",
      amount: balance,
      penaltyFree: age59HalfMet,
      taxFree: false,
    },
  ];
}

/** Traditional (preTax) slice of a 401k/403b: always taxable; penalty-free once Rule of 55
 *  applies to this account or at 59½ (same gate as its Roth slice: it frees the whole plan). */
export function computeEmployerPlanPreTaxAccess(
  balance: number,
  age59HalfMet: boolean,
  ruleOf55Eligible: boolean,
): EarlyAccessSlice[] {
  return [
    {
      label: "Traditional",
      amount: balance,
      penaltyFree: ruleOf55Eligible || age59HalfMet,
      taxFree: false,
    },
  ];
}

/** Roth sub-election of a 401k/403b, pro-rata: basis is realized only as a fraction of a
 *  full distribution. Both fractions share the plan's penalty-free gate; only the basis
 *  fraction is tax-free. */
export function computeEmployerPlanRothAccess(
  balance: number,
  age59HalfMet: boolean,
  ruleOf55Eligible: boolean,
  enteredBasis: number,
): EarlyAccessSlice[] {
  const penaltyFree = ruleOf55Eligible || age59HalfMet;
  const basisFraction = balance > 0 ? Math.min(enteredBasis, balance) : 0;
  const growthFraction = balance - basisFraction;
  return [
    {
      label: "Basis (pro-rata — realized only on a full distribution)",
      amount: basisFraction,
      penaltyFree,
      taxFree: true,
    },
    {
      label: "Growth (pro-rata)",
      amount: growthFraction,
      penaltyFree,
      taxFree: false,
    },
  ];
}

/** Roth IRA, in the order money comes out (IRC § 408A(d)(4)(B)): own contributions are always
 *  open; converted money and growth are locked until 59½. The five-year clocks aren't modelled
 *  (docs/CALCULATIONS.md RET-21), so "qualified" is age alone. */
export function computeRothIraAccess(input: {
  balance: number;
  age59HalfMet: boolean;
  contributionBasis: number;
  conversionBasis: number;
}): EarlyAccessSlice[] {
  const { balance, age59HalfMet } = input;
  const contribution = Math.max(0, Math.min(input.contributionBasis, balance));
  const conversion = Math.max(
    0,
    Math.min(input.conversionBasis, balance - contribution),
  );
  const slices: EarlyAccessSlice[] = [
    {
      label: "Contribution basis",
      amount: contribution,
      penaltyFree: true,
      taxFree: true,
    },
  ];
  if (conversion > 0)
    slices.push({
      label: "Conversion basis",
      amount: conversion,
      penaltyFree: age59HalfMet,
      taxFree: true,
    });
  slices.push({
    label: "Growth",
    amount: balance - contribution - conversion,
    penaltyFree: age59HalfMet,
    taxFree: age59HalfMet,
  });
  return slices;
}

/**
 * One sentence for every surface showing an HSA draw: the engine treats each as non-medical
 * spending (as `computeHsaAccess` does), which can overstate tax.
 */
export const HSA_DRAW_TREATMENT = `Projected as non-medical: taxed as ordinary income, plus a ${formatPercent(HSA_NON_MEDICAL_PENALTY_RATE)} penalty through the year the owner turns ${HSA_NON_MEDICAL_PENALTY_AGE} (the projection can't see the birthday, so it counts that whole year as before ${HSA_NON_MEDICAL_PENALTY_AGE}). Money you spend on qualified medical costs would be tax- and penalty-free at any age, which the projection doesn't model, so it may overstate the tax.`;

/** Whether an HSA's non-medical draws are penalty-free at a plan year's age
 *  (age at Dec 31): the year someone turns 65 counts as before it, the
 *  cautious side, so from the year after. */
function hsaPenaltyFreeAt(age: number): boolean {
  return age > HSA_NON_MEDICAL_PENALTY_AGE;
}

/** HSA, modeled as non-medical spending (medical tax-free use not assumed): like a
 *  Traditional IRA, penalty-free after the year of 65 and always ordinary income; no basis split. */
export function computeHsaAccess(
  balance: number,
  currentAge: number,
): EarlyAccessSlice[] {
  return [
    {
      label: "HSA (non-medical spending in retirement)",
      amount: balance,
      penaltyFree: hsaPenaltyFreeAt(currentAge),
      taxFree: false,
    },
  ];
}

/** Whether 59½ counts as met at a plan year's age (age at Dec 31): the whole
 *  year someone turns 60, and no part of the year before. */
export function age59HalfMetAt(age: number): boolean {
  return age >= AGE_RULES.penaltyFree.age;
}

/** One account's slices under its type's early-access rule; null for a rule
 *  with no age or employer gate, where the whole balance is penalty-free. */
export function earlyAccessSlices(
  rule: EarlyAccessRule,
  account: SliceAccount,
): EarlyAccessSlice[] | null {
  const { balance, currentAge, isRoth, ruleOf55Met } = account;
  const age59HalfMet = age59HalfMetAt(currentAge);
  switch (rule) {
    case "ira_59_half":
      return isRoth
        ? computeRothIraAccess({ ...account, age59HalfMet })
        : computeTraditionalIraAccess(balance, age59HalfMet);
    case "employer_plan":
      return isRoth
        ? computeEmployerPlanRothAccess(
            balance,
            age59HalfMet,
            ruleOf55Met,
            account.contributionBasis + account.conversionBasis,
          )
        : computeEmployerPlanPreTaxAccess(balance, age59HalfMet, ruleOf55Met);
    case "hsa_non_medical":
      return computeHsaAccess(balance, currentAge);
    case "none":
      return null;
    default:
      return assertNever(rule);
  }
}

/** One account's year, as its slices read it. */
export type SliceAccount = {
  balance: number;
  /** Age at Dec 31: 59½ and the HSA's 65 are both read from it. */
  currentAge: number;
  isRoth: boolean;
  /** This account's Rule of 55 result for the year (employer plans). */
  ruleOf55Met: boolean;
  contributionBasis: number;
  conversionBasis: number;
};

/** Tax Buckets' slices for one account: `earlyAccessSlices` under the type's
 *  rule; a type with no rule shows its cost-basis split, if it has one. */
export function accountAccessSlices(
  rule: EarlyAccessRule,
  account: SliceAccount,
  costBasis: number | null,
): EarlyAccessSlice[] {
  const slices = earlyAccessSlices(rule, account);
  if (slices) return slices;
  return costBasis != null
    ? computeBrokerageAccess(account.balance, costBasis)
    : [];
}

/** A plain age gate (no separation concept); an employer plan shows its
 *  Rule of 55 status instead. */
export type AgeThresholdStatus = { thresholdAge: number; eligible: boolean };

/** The plain age gate of a type's early-access rule at `age`, a year age; null
 *  for an employer plan and a type with no rule. */
export function ageThresholdStatusOf(
  rule: EarlyAccessRule,
  age: number,
): AgeThresholdStatus | null {
  if (rule === "ira_59_half")
    return {
      thresholdAge: AGE_RULES.penaltyFree.age,
      eligible: age59HalfMetAt(age),
    };
  if (rule === "hsa_non_medical")
    return {
      thresholdAge: HSA_NON_MEDICAL_PENALTY_AGE,
      eligible: hsaPenaltyFreeAt(age),
    };
  return null;
}
