/**
 * Answer key, retirement: early-withdrawal additional tax, Rule of 55, the
 * 59½ and HSA 65 gates, and Roth ordering (the private
 * answer key, § Retirement rules). Ids are
 * the spec's own, prefixed `ret/` (the same letters repeat in other
 * areas); the bracketed part is the docs/CALCULATIONS.md row.
 *
 * Every figure is worked by hand from the rule, never read from `src/`:
 * IRC 72(t)(1) (10% of the part included in income), 72(t)(2)(A)(i) (59½),
 * 72(t)(2)(A)(v) and Pub 575 (2025) p.28 (Rule of 55: separation in or
 * after the year of 55), 72(t)(3)(A) (not for an IRA); IRC 223(f)(2),
 * (f)(4) and Pub 969 (2025) p.10 (HSA: income, plus 20% before 65); IRC
 * 408A(d)(3)(F), (d)(4)(B), Treas. Reg. 1.408A-6 A-5, A-8 and Pub 590-B
 * (2025) pp.33-36 (Roth ordering: regular contributions, then conversions,
 * then earnings);
 * Pub 590-B p.25 and Reg. 1.408-8(c)(3) (a spouse who treats an
 * inherited IRA as their own takes on the age test).
 *
 * The chain under test is the engine's: `computeWithdrawalEligibility`
 * (which dollars of an account are penalty-free this year) feeding
 * `computeEarlyWithdrawalPenalty` (the additional tax on what was drawn
 * beyond them); for a Roth IRA, `drawFromBasis` feeding
 * `splitRothWithdrawalForTax` gives the part that is income.
 *
 * Two places where Ledgr is simpler than the law, so the key's cases for
 * them aren't written:
 * - A plan year has one age for each person, `year − birthYear`. 59½ counts
 *   as met from the year the owner turns 60, so a draw late in the year of
 *   59 (E2) is charged, and one early in the year of 60 isn't.
 * - The five-year clocks aren't covered (`plan-exclusions.ts`). Converted
 *   money bears the 10% until 59½ whatever its year, so E14, E19, E24, E25
 *   and J33 (a conversion past its clock) are charged where the law
 *   doesn't, and E18 (a first Roth under five years old at 62) isn't taxed.
 *
 * Also not written (closed cases):
 * - E9, E10, E11 (72(t) series): not covered.
 * - E12 (SIMPLE 25% in the first two years; Ledgr has no SIMPLE type),
 *   P7, P8 (QCD deduction offset): not covered.
 * - E22, E23 (an HSA draw for medical costs, an HSA owner who is
 *   disabled): closed by decision, every HSA draw is projected as
 *   non-medical (RET-23).
 * Blocked with an item that unblocks them: the `it.todo`s at the end.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  computeWithdrawalEligibility,
  type EligibilityAccountInput,
} from "@/lib/pure/accounts/eligibility";
import { computeEarlyWithdrawalPenalty } from "@/lib/pure/accounts/early-withdrawal-penalty";
import {
  isRuleOf55Eligible,
  resolveSeparationYear,
} from "@/lib/pure/accounts/separation-year";
import {
  drawFromBasis,
  type RothBasisState,
} from "@/lib/pure/accounts/roth-basis-tracking";
import { splitRothWithdrawalForTax } from "@/lib/pure/tax/roth-distribution-tax";
import { getAccountTypeConfig } from "@/lib/config/account-types";
import type { RuleOf55Status } from "@/lib/pure/accounts/account-balances.types";

// ---------------------------------------------------------------------------
// Inputs: one invented owner, one account, one plan year
// ---------------------------------------------------------------------------

const indKey = (a: {
  name: string;
  category: string;
  taxType: string;
  ownerPersonId?: number;
}) => `${a.name}|${a.category}|${a.taxType}|${a.ownerPersonId ?? "joint"}`;

/** A balance far above any draw below, so the draw never empties the
 *  account (the penalty is on what's drawn, not on what's left). */
const BIG_BALANCE = 1_000_000;

/** One account's year: the additional tax on `take`, and the dollars of
 *  the account that were penalty-free. */
function yearDraw(opts: {
  account: EligibilityAccountInput;
  year: number;
  take: number;
  balance?: number;
  basis?: RothBasisState;
}): { penalty: number; penaltyFree: number } {
  const key = indKey(opts.account);
  const exposure = computeWithdrawalEligibility({
    year: opts.year,
    indAccounts: [opts.account],
    indBalance: new Map([[key, opts.balance ?? BIG_BALANCE]]),
    indKey,
    indBasis: new Map(opts.basis ? [[key, opts.basis]] : []),
  });
  const priced = computeEarlyWithdrawalPenalty({
    exposure,
    withdrawnByKey: new Map([[key, opts.take]]),
  });
  return {
    penalty: priced.penaltyCost,
    penaltyFree: exposure.byKey.get(key)!.penaltyFreeAmount,
  };
}

const owned = (
  category: EligibilityAccountInput["category"],
  taxType: string,
  birthYear: number,
  extra: Partial<EligibilityAccountInput> = {},
): EligibilityAccountInput => ({
  name: `${category} ${taxType}`,
  category,
  taxType,
  ownerPersonId: 1,
  ownerBirth: { year: birthYear, month: 1 },
  ...extra,
});

/** A Traditional IRA draw: no basis (Ledgr has no IRA basis input), so
 *  the whole draw is income and the additional tax is 10% of it. */
const iraPenalty = (
  birthYear: number,
  year: number,
  take: number,
  birthMonth = 1,
) =>
  yearDraw({
    account: owned("ira", "preTax", birthYear, {
      ownerBirth: { year: birthYear, month: birthMonth },
    }),
    year,
    take,
  }).penalty;

/** A Traditional 401(k) whose owner left the plan's employer in
 *  `separatedOn` (a job end date already past by the draw). */
function plan401k(birthYear: number, separatedOn: string, drawOn: string) {
  const separation = resolveSeparationYear({
    explicitSeparationYear: null,
    linkedJobs: [{ endDate: new Date(separatedOn), isSpeculative: false }],
    currentDate: new Date(drawOn),
  });
  const ruleOf55: RuleOf55Status = {
    eligible: isRuleOf55Eligible(separation.year!, birthYear),
    separationYear: separation.year,
    source: separation.source,
    knownFutureSeparationYear: null,
  };
  return owned("401k", "preTax", birthYear, { ruleOf55 });
}

const basisOf = (
  contributionBasis: number,
  conversionBasis: number,
  year: number,
): RothBasisState => ({
  contributionBasis,
  conversionBasis,
  sourceYear: year,
  isSeeded: false,
  stale: false,
});

/** A Roth IRA year: what part of `take` is income, and its additional
 *  tax. The balance is the three parts and nothing else. */
function rothYear(opts: {
  birthYear: number;
  year: number;
  regular: number;
  conversions: number;
  earnings?: number;
  take: number;
}): { income: number; penalty: number } {
  const balance = opts.regular + opts.conversions + (opts.earnings ?? 0);
  const basis = basisOf(opts.regular, opts.conversions, opts.year);
  const account = owned("ira", "taxFree", opts.birthYear);
  const key = indKey(account);
  const { penalty } = yearDraw({
    account,
    year: opts.year,
    take: opts.take,
    balance,
    basis,
  });
  const draw = drawFromBasis({
    state: basis,
    orderingRule: getAccountTypeConfig("ira").rothOrderingRules!,
    balanceBeforeWithdrawal: balance,
    withdrawal: opts.take,
  });
  const split = splitRothWithdrawalForTax({
    accounts: [{ indKey: key, ownerBirth: account.ownerBirth }],
    draws: new Map([[key, draw]]),
    year: opts.year,
  });
  return { income: split.taxableGrowth, penalty };
}

// ---------------------------------------------------------------------------
// A. The 10% and the 59½ gate (IRC 72(t)(1), (t)(2)(A)(i))
// ---------------------------------------------------------------------------

describe("answer key: the 10% additional tax and 59½", () => {
  it("ret/P9 [RET-18] Tom, 35, 3,000 from an IRA, no basis: 300 (Pub 590-B p.29)", () => {
    // Born 1990, 2025: 35. All 3,000 is income (no basis), no exception:
    // 10% × 3,000 = 300 (IRC 72(t)(1)).
    cents(iraPenalty(1990, 2025, 3_000), 300);
  });

  it("ret/E1 [RET-19] IRA owner born May 1967, 20,000 the day before 59½: 2,000", () => {
    // 59½ is reached on 2026-11-10. 2026-11-09 is before it: 10% × 20,000.
    cents(iraPenalty(1967, 2026, 20_000, 5), 2_000);
  });

  it("ret/E1:60 [RET-19] same IRA owner the next year, at 60: 0", () => {
    // 2027: 59½ was reached in 2026, so nothing of 2027 is before it: 0.
    cents(iraPenalty(1967, 2027, 20_000, 5), 0);
  });

  it("ret/E1:august [RET-19] born August 1967: the year of 59 is all before 59½, 2,000; the year of 60 counts as past it", () => {
    // 59½ falls in February 2027. All of 2026 is before it, by the law.
    // 2027 is the year of 60, which Ledgr counts as past 59½.
    cents(iraPenalty(1967, 2026, 20_000, 8), 2_000);
    cents(iraPenalty(1967, 2027, 20_000, 8), 0);
  });

  it("ret/D7 [RET-19] spouse, 55, treats an inherited IRA as own, takes 10,000: 1,000", () => {
    // Treating it as their own makes it their IRA, under their own age test
    // (Pub 590-B p.25; Reg. 1.408-8(c)(3); spec PEN-17): 55 in 2026 (born
    // 1971), no death exception: 10% × 10,000 = 1,000.
    cents(iraPenalty(1971, 2026, 10_000), 1_000);
  });
});

// ---------------------------------------------------------------------------
// B. Rule of 55 (IRC 72(t)(2)(A)(v), (t)(3)(A); Pub 575 p.28)
// ---------------------------------------------------------------------------

describe("answer key: Rule of 55", () => {
  it("ret/P13 [RET-20] George left at 49, draws in the year he is 55: no Rule of 55 (Pub 575 p.28)", () => {
    // Born 1970, separated 2019 (49): the separation is before the year of
    // 55, so the exception never applies (PEN-4), whatever his age when he
    // draws. 2025 (55): the 401(k) has no penalty-free dollars.
    expect(isRuleOf55Eligible(2019, 1970)).toBe(false);
    const george = plan401k(1970, "2019-06-30", "2025-06-01");
    expect(
      yearDraw({ account: george, year: 2025, take: 10_000 }).penaltyFree,
    ).toBe(0);
  });

  it("ret/E4 [RET-20] born 1971-12-15, separates March 2026, 401(k) 50,000 in April: 0", () => {
    // 2026 is the year he turns 55 (December 15); separation in that year
    // qualifies even though he is 54 on the day (PEN-4; the "age 54" test
    // would charge 5,000).
    cents(
      yearDraw({
        account: plan401k(1971, "2026-03-31", "2026-04-15"),
        year: 2026,
        take: 50_000,
      }).penalty,
      0,
    );
  });

  it("ret/E5 [RET-20] same, separated December 2025: 5,000", () => {
    // 2025 is the year of 54: too early, permanently (PEN-4). 10% × 50,000.
    cents(
      yearDraw({
        account: plan401k(1971, "2025-12-15", "2026-04-15"),
        year: 2026,
        take: 50_000,
      }).penalty,
      5_000,
    );
  });

  it("ret/E6 [RET-20] E4's 401(k) rolled to an IRA first: 5,000", () => {
    // Rule of 55 is for qualified plans only (IRC 72(t)(3)(A); PEN-5): the
    // same 50,000 from an IRA at 55 is charged 10% = 5,000.
    cents(iraPenalty(1971, 2026, 50_000), 5_000);
  });

  it("ret/E8 [RET-20] separates at 50, not public safety: 10%", () => {
    // Born 1976, separated 2026 (50): under 55 and no public-safety
    // exception (72(t)(10) needs a qualified public safety employee; PEN-7):
    // 10% × 10,000 = 1,000.
    cents(
      yearDraw({
        account: plan401k(1976, "2026-02-27", "2026-06-01"),
        year: 2026,
        take: 10_000,
      }).penalty,
      1_000,
    );
  });
});

// ---------------------------------------------------------------------------
// C. HSA at 64 and 65 (IRC 223(f)(2), (f)(4)(C); Pub 969 p.10; audit RT54)
// ---------------------------------------------------------------------------

describe("answer key: HSA non-medical draws at 64 and 65", () => {
  // Every HSA draw is projected as non-medical (RET-23): income at any age
  // (223(f)(2)), plus 20% before 65 (223(f)(4)(A), (C)). Only the
  // additional tax is asserted: no function returns the HSA draw's income
  // on its own (the engine taxes it through the distribution tax rates).
  it("ret/E20 [RET-22] HSA, 64, 10,000 non-medical: 2,000", () => {
    // Born 1962, 2026: 64 < 65. 20% × 10,000 = 2,000.
    cents(
      yearDraw({ account: owned("hsa", "hsa", 1962), year: 2026, take: 10_000 })
        .penalty,
      2_000,
    );
  });

  it("ret/E21 [RET-22] HSA in the year of 65: 2,000 (the year counts as before 65)", () => {
    // Born 1961, 2026: the year of 65. A draw after the birthday owes no
    // additional tax (223(f)(4)(C)), but the plan year can't see the date,
    // so it counts the whole year as before 65, the cautious side
    // (docs/CALCULATIONS.md RET-22): 20% × 10,000 = 2,000.
    cents(
      yearDraw({ account: owned("hsa", "hsa", 1961), year: 2026, take: 10_000 })
        .penalty,
      2_000,
    );
  });

  it("ret/E21:66 [RET-22] HSA the year after 65: 0", () => {
    // Born 1960, 2026: 66, 65 reached before the year began: no
    // additional tax. With E21 this pins the year the gate opens.
    cents(
      yearDraw({ account: owned("hsa", "hsa", 1960), year: 2026, take: 10_000 })
        .penalty,
      0,
    );
  });
});

// ---------------------------------------------------------------------------
// D. Roth ordering (IRC 408A(d)(3)(F), (d)(4)(B); Reg. 1.408A-6 A-5, A-8;
//    Pub 590-B pp.33-36)
// ---------------------------------------------------------------------------

describe("answer key: Roth ordering", () => {
  // Order out (ROTH-1): regular contributions (never income, never
  // charged), then conversions (not income; charged 10% under 59½ in their
  // first five years, ROTH-7), then earnings (income and 10% before 59½,
  // ROTH-10). Every conversion below that is charged is in its first five.
  it("ret/P10 [RET-21] Amelia, 60, takes 7,000: income 0 (Pub 590-B p.36)", () => {
    // 2025, born 1965. 5,000 regular, then 2,000 of the 2021 conversion
    // (80,000, of which 60,000 was taxed): no earnings reached, so no
    // income; over 59½, so no additional tax (ROTH-8).
    cents(
      rothYear({
        birthYear: 1965,
        year: 2025,
        regular: 5_000,
        conversions: 80_000,
        take: 7_000,
      }),
      { income: 0, penalty: 0 },
    );
  });

  it("ret/E13 [RET-21] 52, 2022 conversion in its first five years: income 0, additional tax 1,500", () => {
    // 2026, born 1974. Regular 5,000; 2022 conversion 30,000, all taxed;
    // takes 20,000: 5,000 regular, then 15,000 of the conversion. Income
    // 0; 10% × 15,000 = 1,500.
    cents(
      rothYear({
        birthYear: 1974,
        year: 2026,
        regular: 5_000,
        conversions: 30_000,
        take: 20_000,
      }),
      { income: 0, penalty: 1_500 },
    );
  });

  it("ret/E15 [RET-21] E13 at 60: 0", () => {
    // Born 1966, 2026: 60 ≥ 59½, so the conversion charge is gone
    // (ROTH-8). Income 0.
    cents(
      rothYear({
        birthYear: 1966,
        year: 2026,
        regular: 5_000,
        conversions: 30_000,
        take: 20_000,
      }),
      { income: 0, penalty: 0 },
    );
  });

  it("ret/E17 [RET-21] 52, ordering reaches earnings: income 3,000, additional tax 1,300", () => {
    // 2026, born 1974. Regular 5,000; 2024 conversion 10,000; earnings
    // 3,000; takes all 18,000: 5,000 free; 10,000 conversion charged;
    // 3,000 earnings, income and charged. 10% × 13,000 = 1,300.
    cents(
      rothYear({
        birthYear: 1974,
        year: 2026,
        regular: 5_000,
        conversions: 10_000,
        earnings: 3_000,
        take: 18_000,
      }),
      { income: 3_000, penalty: 1_300 },
    );
  });

  it("ret/W4 [RET-18] Roth 401(k), 57, no Rule of 55, 150,000 with 90,000 basis, takes 60,000: additional tax 2,400", () => {
    // A designated Roth account's nonqualified distribution recovers basis
    // pro rata (IRC 72(e)(8), 402A(d); Pub 575 (2025) "Designated Roth
    // accounts"): 60,000 × 60,000 / 150,000 = 24,000 is income. The 10%
    // is on the part included in income (72(t)(1)): 2,400, not 10% of the
    // whole 60,000.
    cents(
      yearDraw({
        account: owned("401k", "taxFree", 1969),
        year: 2026,
        take: 60_000,
        balance: 150_000,
        basis: basisOf(90_000, 0, 2026),
      }),
      { penalty: 2_400, penaltyFree: 0 },
    );
  });

  it("ret/W5 [RET-18] Roth 401(k), 50, 100,000 with a 20,000 conversion of 2024, takes 10,000: additional tax 1,000", () => {
    // Basis portion 10,000 × 20,000 / 100,000 = 2,000, all from the
    // conversion, which is recaptured (Notice 2010-84 Q&A-12, -13;
    // 408A(d)(3)(F)). 10% × (8,000 income + 2,000) = 1,000.
    cents(
      yearDraw({
        account: owned("401k", "taxFree", 1976),
        year: 2026,
        take: 10_000,
        balance: 100_000,
        basis: basisOf(0, 20_000, 2026),
      }),
      { penalty: 1_000, penaltyFree: 0 },
    );
  });
});

// ── Blocked, with an item that unblocks them ────────────────────────────

describe("answer key: retirement penalty cases blocked on a feature", () => {
  // Inputs and figures for each are in the answer key's Retirement rules.
  const IRA_BASIS = 'v0.11 Retirement rules "No IRA basis input"';
  // E3: IRA 20,000 at 45 with 25% basis pro rata: 1,500. P6: Amy's QCD
  // from an IRA of 30,000 with 10,000 basis (taxable first): 20,000.
  it.todo(`ret/E3: blocked on ${IRA_BASIS}`);
  it.todo(`ret/P6: blocked on ${IRA_BASIS}`);
  // E16: a 2023 conversion of 30,000 of which 10,000 was nontaxable, 52,
  // takes 25,000 in 2026: 2,000 (the taxable part first, ROTH-2; only it
  // is charged, 408A(d)(3)(F)(ii); verdict N6). Ledgr's Roth basis has no
  // field for a conversion's nontaxable part, which comes from IRA basis,
  // so the case has no input to carry it (checked on its first run, as
  // the plan asked).
  it.todo(`ret/E16: blocked on ${IRA_BASIS}`);

  // D1-D6: a spouse's death (filing status, inherited RMDs, the survivor's
  // benefit, the death exception); D7 above is the one that needs none.
  const FIRST_DEATH =
    'v0.11 Retirement rules "Add: survivor benefit and first death"';
  it.todo(`ret/D1: blocked on ${FIRST_DEATH}`);
  it.todo(`ret/D2: blocked on ${FIRST_DEATH}`);
  it.todo(`ret/D3: blocked on ${FIRST_DEATH}`);
  it.todo(`ret/D4: blocked on ${FIRST_DEATH}`);
  it.todo(`ret/D5: blocked on ${FIRST_DEATH}`);
  it.todo(`ret/D6: blocked on ${FIRST_DEATH}`);
});
