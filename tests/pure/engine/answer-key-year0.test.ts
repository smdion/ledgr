/**
 * Answer key, year 0's share (decision D2): a retired household's year 0,
 * and year 0 read by later years as a whole tax year. The household and
 * year 0's share are in `answer-key-behaviors.test.ts`'s docblock.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection, firstSpendingYear } from "@/lib/pure/engine";
import { meetsFirstYearNeed } from "@/lib/pure/retirement/coast-fire";
import { acct, household } from "../fixtures/two-person-household";
import {
  IRA,
  retiredRow,
  taxRates,
  WORKING,
  workingRow,
  years,
} from "./answer-key-behaviors-helpers";
import { planJobs } from "../fixtures/plan-jobs";

/** Ann's and Bo's jobs both ended in 2025. */
const BOTH_ENDED = {
  salaryByPerson: { 1: 60_000, 2: 40_000 },
  jobs: planJobs({
    1: { pay: 60_000, end: 2025 },
    2: { pay: 40_000, end: 2025 },
  }),
};

describe("answer key: year 0 of a retired household (decision D2)", () => {
  // Retired since 2013, need 40,000. D2: year 0 spends the year's
  // remaining share, 40,000 × 10/12 = 33,333.33; at the flat 20% the draw
  // is 33,333.33 ÷ 0.8 = 41,666.6625. The solver accepts a draw whose
  // after-tax proceeds are within a cent of the need (RESIDUAL_TOLERANCE,
  // gross-up-search.ts), so it stops at 41,666.66 (proceeds 33,333.328).
  // That covers the year's RMD (1,000,000 ÷ 24.1 = 41,493.78, Pub 590-B
  // Table II, owner 78 and spouse 65), so no RMD top-up. The RMD itself
  // stays whole (the law sizes it from last Dec 31's balance and never
  // prorates it).
  it("engine/D2-retired [ENG-05] year 0 spends 10/12 of 40,000: 33,333.33, a 41,666.66 draw, the RMD whole at 41,493.78", () => {
    const y0 = years({ decumulationAnnualExpenses: 40_000 })[0]!;
    if (y0.phase !== "decumulation") throw new Error("year 0 isn't retired");
    cents(y0.projectedExpenses, 33_333.33);
    cents(y0.totalWithdrawal, 41_666.66);
    cents(y0.rmdAmount, 41_493.78);
  });

  // As of Dec 20 (past mid-December) year 0 has no months left: it spends
  // nothing, and the sustainable withdrawal, a rate a year, is the first
  // year that draws, 2027's: 40,000 ÷ 0.8 = 50,000 (not 0 ÷ 0).
  it("engine/D2-retired-december [ENG-26] as of Dec 20 year 0 spends nothing; the sustainable withdrawal is 2027's 50,000", () => {
    const result = calculateProjection(
      household(IRA(), {
        decumulationAnnualExpenses: 40_000,
        asOfDate: new Date(2026, 11, 20),
      }),
    );
    const y0 = retiredRow(result.projectionByYear, 2026);
    cents(
      {
        spending: y0.projectedExpenses,
        sustainable: result.sustainableWithdrawal,
      },
      { spending: 0, sustainable: 50_000 },
    );
  });

  // The same household: Coast FIRE's first-year check reads the first year
  // that spends, 2027, whose stated need is 40,000 (no inflation), never
  // year 0's empty 0 against 0. 2027 spends its 40,000: the check passes.
  it("retirement/D2-coast-fire-december [ENG-23] as of Dec 20 the first-year need is 2027's 40,000, met by 2027's spending", () => {
    const result = calculateProjection(
      household(IRA(), {
        decumulationAnnualExpenses: 40_000,
        asOfDate: new Date(2026, 11, 20),
      }),
    );
    cents(
      {
        firstYear: firstSpendingYear(result.projectionByYear)?.year ?? 0,
        need: result.firstDecumulationYearStatedNeed ?? Number.NaN,
        meets: meetsFirstYearNeed(result) ? 1 : 0,
      },
      { firstYear: 2027, need: 40_000, meets: 1 },
    );
  });

  // The same household, Ann claimed at 70 on 12,000 a year (no inflation).
  // D2 with owner Q-D2-SS: year 0 is paid the year's share of it, as it
  // spends its share: 12,000 × 10/12 = 10,000; year 1 the whole 12,000.
  it("engine/D2-retired-ss [ENG-05] year 0 is paid 10/12 of its Social Security: 10,000 of 12,000; year 1 all of it", () => {
    const ys = years({
      decumulationAnnualExpenses: 40_000,
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Ann",
          birthYear: 1948,
          startAge: 70,
          annualAmount: 12_000,
        },
        {
          personId: 2,
          personName: "Bo",
          birthYear: 1961,
          startAge: 70,
          annualAmount: 0,
        },
      ],
    });
    const [y0, y1] = [retiredRow(ys, 2026), retiredRow(ys, 2027)];
    cents(
      {
        y0: y0.ssIncome,
        y0Ann: y0.ssIncomeByPerson?.[0]?.amount ?? Number.NaN,
        y1: y1.ssIncome,
      },
      { y0: 10_000, y0Ann: 10_000, y1: 12_000 },
    );
  });
});

describe("answer key: year 0 read by later years as a whole tax year (decision D2)", () => {
  // As of October 1, year 0 has 3 of 12 months left (context.ts: Oct 1 is
  // before mid-month, so October counts). Bo's IRA only (66 in 2027, no RMD
  // until 75), so every draw is the need's. Both are on Medicare from 2026.
  // The months before October had draws too: the tax year later years read
  // (IRMAA two years on, 42 USC 1395r(i)(4)(B)(i); the next year's senior
  // deduction) is year 0's draw at its rate a year, draw ÷ 3/12.
  const OCTOBER = new Date(2026, 9, 1);
  const BO_IRA = () => [acct("Bo IRA", "ira", 2_000_000, 2)];
  const noTax = taxRates({
    taxBrackets: [{ threshold: 0, baseWithholding: 0, rate: 0 }],
    standardDeduction: undefined,
  });
  /** A flat 10% with no deduction but the senior one: 6,000 a person 65+,
   *  less 6% of MAGI over 150,000 (MFJ), through 2028. */
  const tenPercent = (changes: Parameters<typeof taxRates>[0] = {}) =>
    taxRates({
      taxBrackets: [{ threshold: 0, baseWithholding: 0, rate: 0.1 }],
      standardDeduction: 0,
      additionalStdDeduction65PerSenior: 0,
      obbbaSeniorDeductionPerPerson: 6_000,
      obbbaSeniorPhaseoutStart: 150_000,
      obbbaSeniorPhaseoutRate: 0.06,
      obbbaSeniorSunsetYear: 2028,
      ...changes,
    });

  // Need 240,000, no tax: year 0 draws 240,000 × 3/12 = 60,000, a rate of
  // 60,000 ÷ 3/12 = 240,000 a year. MFJ's first tier is MAGI over 218,000:
  // 1,148.40 a person (CMS26), 2,296.80 for both. 2026 has no earlier year
  // (a plan that starts retired), so it reads its own whole year, 240,000,
  // and pays its share: 2,296.80 × 3/12 = 574.20. 2027 reads its own
  // 240,000: 2,296.80. 2028 reads 2026 as a whole year: 2,296.80 (not the
  // 60,000 of the months left, which is under every tier).
  it("engine/D2-retired-irmaa-lookback [RET-16] 2028 reads year 0's 60,000 as 240,000 a year: 2,296.80; year 0 pays its share, 574.20", () => {
    const ys = years(
      { decumulationAnnualExpenses: 240_000, asOfDate: OCTOBER },
      BO_IRA(),
      noTax,
    );
    cents(
      {
        draw0: retiredRow(ys, 2026).totalWithdrawal,
        y0: retiredRow(ys, 2026).irmaaCost,
        y1: retiredRow(ys, 2027).irmaaCost,
        y2: retiredRow(ys, 2028).irmaaCost,
      },
      { draw0: 60_000, y0: 574.2, y1: 2_296.8, y2: 2_296.8 },
    );
  });

  // Need 180,000 at a flat 10%. Year 0 needs 45,000: its draw D is a rate of
  // 4D a year, and its senior deduction phases out on that same year's MAGI
  // (IRC 151(d)(5)(C)): S = 12,000 − 2 × 6% × (4D − 150,000). D − 10% × (D −
  // S) = 45,000 → 0.852D = 42,000, D = 49,295.77, a MAGI of 197,183.10 and
  // S 6,338.03. 2027 (before the 2029 sunset) reads that S: its draw is
  // (180,000 − 633.80) ÷ 0.9 = 199,295.77, its tax 19,295.77 (the months
  // left's 49,295.77 would keep the whole 12,000: tax 18,666.67).
  it("engine/D2-retired-senior-phaseout [TAX-22] year 0's senior deduction phases out on its own rate, 197,183.10, and 2027's on the same: 6,338.03; 2027's tax 19,295.77", () => {
    const ys = years(
      { decumulationAnnualExpenses: 180_000, asOfDate: OCTOBER },
      BO_IRA(),
      tenPercent(),
    );
    cents(
      {
        draw0: retiredRow(ys, 2026).totalWithdrawal,
        draw1: retiredRow(ys, 2027).totalWithdrawal,
        tax1: retiredRow(ys, 2027).taxCost,
      },
      { draw0: 49_295.77, draw1: 199_295.77, tax1: 19_295.77 },
      0.02,
    );
  });

  // The same need, 2026 a gap year 0 (both jobs ended in 2025, the plan
  // retires in 2028): a gap year is a tax year with a return of its own, so
  // its senior deduction phases out on its own MAGI too: a 49,295.77 draw.
  it("engine/SR-gap-first [TAX-22] a gap year 0 phases its senior deduction out on its own rate: a 49,295.77 draw", () => {
    const ys = years(
      {
        ...WORKING,
        retirementYear: 2028,
        decumulationAnnualExpenses: 180_000,
        annualExpenses: 180_000,
        asOfDate: OCTOBER,
        ...BOTH_ENDED,
      },
      BO_IRA(),
      tenPercent(),
    );
    cents(
      { gap0: workingRow(ys, 2026).gapDraw?.withdrawal ?? Number.NaN },
      { gap0: 49_295.77 },
      0.02,
    );
  });

  // As of December 20 year 0 has no months left and records no tax year, so
  // 2027 is the first year with one, and reads its own MAGI D: S = 12,000 −
  // 12% × (D − 150,000), D − 10% × (D − S) = 180,000 → 0.888D = 177,000, D =
  // 199,324.32, tax 19,324.32.
  it("engine/SR-no-months [TAX-22] with no months left in year 0, 2027 phases its senior deduction out on its own MAGI: tax 19,324.32", () => {
    const ys = years(
      { decumulationAnnualExpenses: 180_000, asOfDate: new Date(2026, 11, 20) },
      BO_IRA(),
      tenPercent(),
    );
    cents(
      {
        draw: retiredRow(ys, 2027).totalWithdrawal,
        tax: retiredRow(ys, 2027).taxCost,
      },
      { draw: 199_324.32, tax: 19_324.32 },
      0.02,
    );
  });

  // The same as of December 20, 2028: the first tax year is 2029, past the
  // deduction's last year (IRC 151(d)(5)(C)). 180,000 ÷ 0.9 = 200,000, tax
  // 20,000.
  it("engine/SR-after-sunset [TAX-22] a first tax year of 2029 takes no senior deduction: tax 20,000", () => {
    const ys = years(
      {
        decumulationAnnualExpenses: 180_000,
        asOfDate: new Date(2028, 11, 20),
        currentAge: 80,
      },
      BO_IRA(),
      tenPercent(),
    );
    cents({ tax: retiredRow(ys, 2029).taxCost }, { tax: 20_000 }, 0.02);
  });

  // Need 180,000 at a flat 10% (as above). Conversions fill 10% up to
  // 1,000,000, capped under the next IRMAA cliff, 218,000, which 2028's
  // premium reads off 2026. At a MAGI of 218,000 year 0's senior deduction
  // is 12,000 − 12% × 68,000 = 3,840, so its draw is (45,000 − 384) ÷ 0.9 =
  // 49,573.33, a rate of 198,293.33, and the room is 19,706.67 (the months
  // left's 49,573.33 would leave 168,426.67, and 2028 would read more than
  // 218,000). 2028 reads 218,000: no tier, 0.
  it("engine/D2-retired-conversion-cap [RET-16] year 0's conversion stops at the cliff its whole year meets: 19,706.67; 2028 pays 0", () => {
    const ys = years(
      {
        decumulationAnnualExpenses: 180_000,
        asOfDate: OCTOBER,
        irmaaAwareRothConversions: true,
      },
      [
        ...BO_IRA(),
        acct("Bo brokerage", "brokerage", 1_000_000, 2, "afterTax"),
      ],
      tenPercent({
        taxBrackets: [
          { threshold: 0, baseWithholding: 0, rate: 0.1 },
          { threshold: 1_000_000, baseWithholding: 100_000, rate: 0.3 },
        ],
        enableRothConversions: true,
        rothConversionTarget: 0.1,
      }),
    );
    cents(
      {
        converted: retiredRow(ys, 2026).rothConversionAmount,
        y2: retiredRow(ys, 2028).irmaaCost,
      },
      { converted: 19_706.67, y2: 0 },
      0.02,
    );
  });

  // As of December 20 year 0 has no months left (engine/D2-retired-december): it
  // spends nothing and draws only Ann's whole RMD, so it has no year's rate
  // to read. It records no tax year, and 2028's premium reads its own MAGI:
  // 240,000, over 218,000, 2,296.80 (an RMD-only record of 2,000,000 ÷
  // 24.1 = 82,987.55 would read as no tier, 0).
  it("engine/D2-december-no-record [RET-16] a year 0 with no months left records no tax year: 2028 reads its own 240,000, 2,296.80", () => {
    const ys = years(
      { decumulationAnnualExpenses: 240_000, asOfDate: new Date(2026, 11, 20) },
      [acct("Traditional IRA", "ira", 2_000_000, 1)],
      noTax,
    );
    cents({ y2: retiredRow(ys, 2028).irmaaCost }, { y2: 2_296.8 });
  });

  // Both 60 (born 1966), on the ACA, no tax: need 100,000, so year 0 draws
  // 100,000 × 3/12 = 25,000, a rate of 100,000 a year. The ACA credit's
  // cliff reads the coverage year's whole MAGI against 400% of the
  // two-person poverty line, 4 × 21,150 = 84,600 (IRC 36B(c)(1)(A)):
  // 100,000 is over it, so year 0's credit is lost, as 2027's is (the
  // months left's 25,000 would keep it).
  it("engine/D2-retired-aca-whole-year [RET-16] year 0's ACA cliff reads its whole year, 100,000 over 84,600: lost", () => {
    const under65 = [1966, 1966];
    const ys = years(
      {
        decumulationAnnualExpenses: 100_000,
        asOfDate: OCTOBER,
        currentAge: 60,
        birthYear: 1966,
        perPersonBirthYears: under65,
        socialSecurityEntries: under65.map((birthYear, i) => ({
          personId: i + 1,
          personName: i === 0 ? "Ann" : "Bo",
          birthYear,
          startAge: 70,
          annualAmount: 0,
        })),
        enableAcaAwareness: true,
      },
      BO_IRA(),
      noTax,
    );
    expect([
      retiredRow(ys, 2026).acaStatus,
      retiredRow(ys, 2027).acaStatus,
    ]).toEqual(["lost", "lost"]);
  });

  // A gap year 0 as of December 20 has no months left either: it records
  // no tax year, so 2028 (both jobs ended in 2025, retired from 2028) reads
  // its own 240,000: 2,296.80 (a record of the empty year 0 would read 0).
  it("engine/D2-gap-december-no-record [RET-16] a gap year 0 with no months left records no tax year: 2028 reads its own 240,000, 2,296.80", () => {
    const ys = years(
      {
        ...WORKING,
        retirementYear: 2028,
        decumulationAnnualExpenses: 240_000,
        annualExpenses: 240_000,
        asOfDate: new Date(2026, 11, 20),
        ...BOTH_ENDED,
      },
      BO_IRA(),
      noTax,
    );
    cents({ y2028: retiredRow(ys, 2028).irmaaCost }, { y2028: 2_296.8 });
  });

  // A working year 0 as of December 20 has no months left, but its wages
  // are a whole year's already: 300,000, recorded as they are. 2028, the
  // first retired year, reads that worked 2026: over 274,000, the second
  // MFJ tier, 2,884.80 a person (CMS26), 5,769.60 for both.
  it("engine/D2-working-december-record [RET-16] a working year 0 with no months left records its wages: 2028 reads 300,000, 5,769.60", () => {
    const ys = years(
      {
        ...WORKING,
        currentSalary: 300_000,
        retirementYear: 2028,
        decumulationAnnualExpenses: 40_000,
        asOfDate: new Date(2026, 11, 20),
      },
      BO_IRA(),
      noTax,
    );
    cents({ y2028: retiredRow(ys, 2028).irmaaCost }, { y2028: 5_769.6 });
  });

  // A working year 0 records only the months each earner worked. As of
  // April 1 (January–March before the plan), Ann's job at 300,000 a year
  // started March 1, 2 months in, and she works on to 2028: 2026 is
  // March–December, 300,000 × 10/12 = 250,000. 2028 reads it: over 218,000,
  // the first MFJ tier, 2,296.80 (a whole year's 300,000 would be the
  // second, 5,769.60).
  it("engine/Y0-working-record-job-start [RET-16] a working year 0's record counts from a job started in it: 250,000, 2,296.80", () => {
    const ys = years(
      {
        ...WORKING,
        currentSalary: 300_000,
        salaryPersonId: 1,
        retirementYear: 2028,
        decumulationAnnualExpenses: 0,
        asOfDate: new Date(2026, 3, 1),
        jobs: planJobs({ 1: { pay: 300_000, start: "2026-03-01" } }),
      },
      BO_IRA(),
      noTax,
    );
    cents({ y2028: retiredRow(ys, 2028).irmaaCost }, { y2028: 2_296.8 });
  });

  // Each earner's months run at their own pay. As of July 1 (January–June
  // before the plan), Ann earns 200,000 all year, and Bo's job at 100,000
  // started June 1, 5 months in: June–December, 100,000 × 7/12 =
  // 58,333.33. 2026 is 258,333.33: the first MFJ tier, 2,296.80 (a whole
  // year's 300,000 is the second, 5,769.60; the household's 300,000 × 7/12
  // = 175,000 is under every tier).
  it("engine/Y0-working-record-two-earners [RET-16] a working year 0's record runs each earner's own months: 258,333.33, 2,296.80", () => {
    const ys = years(
      {
        ...WORKING,
        currentSalary: 300_000,
        salaryByPerson: { 1: 200_000, 2: 100_000 },
        retirementYear: 2028,
        decumulationAnnualExpenses: 0,
        asOfDate: new Date(2026, 6, 1),
        jobs: planJobs({ 2: { pay: 100_000, start: "2026-06-01" } }),
      },
      BO_IRA(),
      noTax,
    );
    cents({ y2028: retiredRow(ys, 2028).irmaaCost }, { y2028: 2_296.8 });
  });

  // The first retirement year after a working year: Ann works through 2026
  // at 170,000 with no saving, so 2026 records 170,000 of W-2 wages, a
  // whole year's (`fullYearWages`). 2027, the first retired year (Ann 79,
  // Bo 66), phases its senior deduction out on that: each 6,000 less 6% ×
  // (170,000 − 150,000) = 1,200, so 9,600 for both (IRC 151(d)(5)(C)). Its
  // draw D pays 10% × (D − 9,600) and leaves 40,000: D = (40,000 − 960) ÷
  // 0.9 = 43,377.78, its tax 3,377.78 (with no MAGI known there is no
  // deduction: 44,444.44 and 4,444.44).
  it("engine/D2-first-retired-senior [TAX-22] 2027 reads 2026's 170,000 of wages: a 9,600 senior deduction, tax 3,377.78", () => {
    const ys = years(
      {
        ...WORKING,
        currentSalary: 170_000,
        retirementYear: 2027,
        decumulationAnnualExpenses: 40_000,
      },
      BO_IRA(),
      tenPercent(),
    );
    cents(
      {
        draw: retiredRow(ys, 2027).totalWithdrawal,
        tax: retiredRow(ys, 2027).taxCost,
      },
      { draw: 43_377.78, tax: 3_377.78 },
      0.02,
    );
  });

  // A gap year 0: both jobs ended in 2025, the plan retires in 2028. No pay
  // and no tax: 2026's gap draw is 240,000 × 3/12 = 60,000, a rate of
  // 240,000 a year; 2027's is 240,000. 2028, the first retired year, reads
  // 2026 as a whole year: 2,296.80 (as 2029 reads 2027).
  it("engine/D2-gap-irmaa-lookback [RET-16] 2028 reads a gap year 0's 60,000 draw as 240,000 a year: 2,296.80", () => {
    const ys = years(
      {
        ...WORKING,
        retirementYear: 2028,
        decumulationAnnualExpenses: 240_000,
        annualExpenses: 240_000,
        asOfDate: OCTOBER,
        ...BOTH_ENDED,
      },
      BO_IRA(),
      noTax,
    );
    cents(
      {
        gap0: workingRow(ys, 2026).gapDraw?.withdrawal ?? Number.NaN,
        y2028: retiredRow(ys, 2028).irmaaCost,
        y2029: retiredRow(ys, 2029).irmaaCost,
      },
      { gap0: 60_000, y2028: 2_296.8, y2029: 2_296.8 },
    );
  });
});
