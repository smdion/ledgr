/**
 * Before 59½ each dollar in an account part is open or locked: per projected year, how much of
 * each part draws the early-withdrawal penalty (its `early-access.ts` slices). It computes the
 * partition only; `routeForMode` draws open money first.
 */
import type { AccountCategory } from "@/lib/config/account-types";
import {
  isTaxFreeBucket,
  earlyAccessRuleOf,
  isRetirementMoney,
  getAllCategories,
} from "@/lib/config/account-types";
import {
  earlyAccessSlices,
  openAmount,
} from "@/lib/pure/accounts/early-access";
import { ownedReason } from "@/lib/pure/accounts/eligibility-reason-of";
import { projectRuleOf55 } from "@/lib/pure/accounts/tax-buckets/tax-bucket-projection";
import type { Birth } from "@/lib/pure/household/age";
import type { RuleOf55Status } from "@/lib/pure/accounts/account-balances.types";
import { HALF_CENT } from "@/lib/constants";
import { ageInYear } from "@/lib/utils/date";
import { roundToCents } from "@/lib/utils/math";
import type { RothBasisState } from "@/lib/pure/accounts/roth-basis-tracking";
import type { IndKeyFn } from "@/lib/pure/accounts/account-part";
import { categorySide } from "@/lib/pure/accounts/category-side";
import type { EligibilityReason } from "@/lib/config/eligibility-reason";

/** The structural subset of `IndividualAccountInput` this module needs, named locally
 *  so it needn't track that type's unrelated fields. */
export type EligibilityAccountInput = {
  name: string;
  category: AccountCategory;
  taxType: string;
  ownerPersonId?: number;
  ruleOf55?: RuleOf55Status | null;
  /** `ownerPersonId`'s birth; in a projection, the owner's in `people`. */
  ownerBirth?: Birth;
  /** Passed straight to `projectRuleOf55` (`opts.forceIneligible`); never checked here,
   *  since Rule-of-55-ineligible is not locked (pro_rata is "Rule of 55 OR 59½"). */
  ruleOf55ForceIneligible?: boolean;
  /** The owner's planned retirement year — caps when a still-active job is
   *  assumed to end (see `projectRuleOf55`'s `opts.ownerRetirementYear`). */
  ownerRetirementYear?: number;
  /** "Retirement" | "Portfolio" | undefined (= Retirement). Portfolio-parented exposure is
   *  left out of the category totals, since `computeNonRetirementExclusion` already excludes
   *  those accounts whole. */
  parentCategory?: string;
};

/** One account's open (penalty-free) and locked (penalty-exposed) dollars this projected
 *  year; the two always add to the balance. */
export type AccountEligibility = {
  indKey: string;
  category: AccountCategory;
  taxType: string;
  /** Dollars drawable this year with no penalty: `openAmount`. */
  penaltyFreeAmount: number;
  /** Balance − penaltyFreeAmount: drawn last, with the penalty. */
  penaltyExposedAmount: number;
  /** Every dollar is penalty-exposed: nothing drawable penalty-free and
   *  something exposed. */
  locked: boolean;
  /** Which early-access rule decided the verdict above, with the age, year
   *  or basis that drove it; absent only where `ownedReason` gives none. */
  reason?: EligibilityReason;
  /** A Roth part's own contributions at the year's start: the share of a workplace Roth's
   *  draw the penalty is not on (`penalizedAmountOf`). Absent for any other part. */
  rothContributionBasis?: number;
};

export type EligibilityRecord = {
  byKey: Map<string, AccountEligibility>;
  /** Sum of every retirement part's `penaltyExposedAmount`; at 0 nothing is locked. */
  totalPenaltyExposed: number;
  penaltyExposedTrad: Record<AccountCategory, number>;
  penaltyExposedRoth: Record<AccountCategory, number>;
  penaltyExposedTotal: Record<AccountCategory, number>;
};

let zeroTemplate: Readonly<Record<string, number>> | undefined;

/** Every category at $0, copied from one map built once (each projected year builds several). */
function zeroByCategory(): Record<AccountCategory, number> {
  zeroTemplate ??= Object.fromEntries(getAllCategories().map((c) => [c, 0]));
  return { ...zeroTemplate } as Record<AccountCategory, number>;
}

/** One part's open dollars this year, and why. With no owner (a joint account) there is no
 *  age to gate on: all of it is open. */
function partThisYear(
  account: EligibilityAccountInput,
  year: number,
  balance: number,
  basis: RothBasisState | undefined,
): Pick<
  AccountEligibility,
  "penaltyFreeAmount" | "penaltyExposedAmount" | "locked" | "reason"
> {
  const birth = account.ownerBirth;
  if (birth == null)
    return {
      penaltyFreeAmount: balance,
      penaltyExposedAmount: 0,
      locked: false,
      reason: { kind: "no_owner" },
    };
  const rule = earlyAccessRuleOf(account.category);
  const isRoth = isTaxFreeBucket(account.taxType);
  const currentAge = ageInYear(birth.year, year);
  // Rule of 55 in `year`: the Tax Buckets "at retirement" resolver.
  const ruleOf55 =
    rule === "employer_plan"
      ? projectRuleOf55(account.ruleOf55 ?? null, year, birth.year, {
          forceIneligible: account.ruleOf55ForceIneligible,
          ownerRetirementYear: account.ownerRetirementYear,
        })
      : null;
  const slices = earlyAccessSlices(rule, {
    balance,
    currentAge,
    isRoth,
    ruleOf55Met: ruleOf55?.eligible ?? false,
    contributionBasis: basis?.contributionBasis ?? 0,
    conversionBasis: basis?.conversionBasis ?? 0,
  });
  const penaltyFreeAmount = slices ? openAmount(slices) : balance;
  const penaltyExposedAmount = roundToCents(
    Math.max(0, balance - penaltyFreeAmount),
  );
  const partition = {
    penaltyFreeAmount,
    penaltyExposedAmount,
    locked: penaltyFreeAmount <= HALF_CENT && penaltyExposedAmount > 0,
  };
  const reason = ownedReason(
    {
      rule,
      isRoth,
      currentAge,
      ruleOf55,
      ruleOf55ForceIneligible: account.ruleOf55ForceIneligible,
      balance,
    },
    partition,
  );
  return { ...partition, ...(reason ? { reason } : {}) };
}

/**
 * Every part's open and locked dollars for one year, from its `indBalance`, its owner and its
 * "now" Rule of 55. Roth basis comes from tracked basis (the same figure the UI shows); a Roth
 * part with none tracked throws.
 */
export function computeWithdrawalEligibility(input: {
  year: number;
  indAccounts: EligibilityAccountInput[];
  indBalance: Map<string, number>;
  indKey: IndKeyFn;
  indBasis: Map<string, RothBasisState>;
}): EligibilityRecord {
  const { year, indAccounts, indBalance, indKey, indBasis } = input;
  const byKey = new Map<string, AccountEligibility>();
  const penaltyExposedTrad = zeroByCategory();
  const penaltyExposedRoth = zeroByCategory();
  const penaltyExposedTotal = zeroByCategory();
  let totalPenaltyExposed = 0;

  for (const ia of indAccounts) {
    const key = indKey(ia);
    const isRoth = isTaxFreeBucket(ia.taxType);
    const basis = isRoth ? indBasis.get(key) : undefined;
    if (isRoth && !basis)
      throw new Error(`Roth part ${key} has no tracked basis`);
    const part = partThisYear(ia, year, indBalance.get(key) ?? 0, basis);
    byKey.set(key, {
      indKey: key,
      category: ia.category,
      taxType: ia.taxType,
      ...part,
      ...(basis ? { rothContributionBasis: basis.contributionBasis } : {}),
    });

    // A Portfolio-parented account stays out of these aggregates:
    // computeNonRetirementExclusion excludes it wholesale, and counting it
    // here too would remove its dollars twice. Its `byKey` entry stays.
    const { penaltyExposedAmount } = part;
    if (penaltyExposedAmount <= 0 || !isRetirementMoney(ia.parentCategory))
      continue;
    totalPenaltyExposed += penaltyExposedAmount;
    penaltyExposedTotal[ia.category] += penaltyExposedAmount;
    const side = isRoth ? penaltyExposedRoth : penaltyExposedTrad;
    side[ia.category] += penaltyExposedAmount;
  }

  return {
    byKey,
    totalPenaltyExposed,
    penaltyExposedTrad,
    penaltyExposedRoth,
    penaltyExposedTotal,
  };
}

/**
 * Per-category Portfolio-parented balances, excluded from retirement routing wholesale (no
 * age gate or opt-out). Never overlaps the penalty partition, so `subtractExcluded` sums both;
 * the accounts still grow and take contributions.
 */
export type NonRetirementExclusion = {
  total: Record<AccountCategory, number>;
  trad: Record<AccountCategory, number>;
  roth: Record<AccountCategory, number>;
  grandTotal: number;
};

export function computeNonRetirementExclusion(
  indAccounts: {
    name: string;
    category: AccountCategory;
    taxType: string;
    ownerPersonId?: number;
    parentCategory?: string;
  }[],
  indBalance: Map<string, number>,
  indKey: IndKeyFn,
): NonRetirementExclusion {
  const total = zeroByCategory();
  const trad = zeroByCategory();
  const roth = zeroByCategory();
  const bySide = { traditional: trad, roth, balance: null };
  let grandTotal = 0;

  for (const ia of indAccounts) {
    if (isRetirementMoney(ia.parentCategory)) continue;
    const balance = Math.max(0, indBalance.get(indKey(ia)) ?? 0);
    if (balance <= 0) continue;
    total[ia.category] += balance;
    grandTotal += balance;
    const sideTotal = bySide[categorySide(ia.category, ia.taxType)];
    if (sideTotal) sideTotal[ia.category] += balance;
  }

  const roundCategoryMap = (m: Record<AccountCategory, number>) => {
    for (const c of getAllCategories()) m[c] = roundToCents(m[c]);
    return m;
  };

  return {
    total: roundCategoryMap(total),
    trad: roundCategoryMap(trad),
    roth: roundCategoryMap(roth),
    grandTotal: roundToCents(grandTotal),
  };
}
