// Age rules as Ledgr applies them: each is met in a plan year by the age
// reached by Dec 31, in whole years (`year - birthYear`). Tests of an age
// against a rule go through lib/pure/household/age.ts.
import { PENALTY_FREE_AGE } from "@/lib/constants";

export type AgeRule = { readonly age: number };

export const AGE_RULES = {
  /** Retirement-account draws free of the 10% additional tax (IRC
   *  §72(t)(2)(A)(i): 59½), counted in whole years: from the year the owner
   *  turns 60. For births through June that is up to six months after the
   *  half-year birthday; for later births, up to six months before it. */
  penaltyFree: { age: PENALTY_FREE_AGE },
  /** A return's 65+ deductions: the IRC §63(f)(1) add-on and the senior
   *  deduction (§151(d)(5)(C)), each per person 65+ on the return. */
  taxAge65: { age: 65 },
  /** The child tax credit stops in the year a child turns 17 (IRC §24(c)(1)). */
  childCreditEnds: { age: 17 },
} as const satisfies Record<string, AgeRule>;

export type AgeRuleKey = keyof typeof AGE_RULES;

/** Medicare's age (Social Security Act §226): IRMAA starts.
 *  It runs from a month, not a year: lib/pure/household/medicare.ts. */
export const MEDICARE_AGE = 65;
