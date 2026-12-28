/**
 * Answer key, retiring in year 0: with no earner, and a paid year 0 split
 * at the job's end month. The household and year 0's share are in
 * `answer-key-behaviors.test.ts`'s docblock.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import { planJobs } from "../fixtures/plan-jobs";
import { noteTexts } from "../../helpers/note-texts";
import {
  bands,
  IRA,
  retiredRow,
  taxRates,
  WORKING,
  years,
} from "./answer-key-behaviors-helpers";

describe("answer key: retiring this year with no earner (EN3)", () => {
  // Retirement year 2026 = year 0, nobody earns (no salary). The year is a
  // retirement year, as it is for a household already retired (engine/D2-retired):
  // it spends its 10 months left, 40,000 × 10/12 = 33,333.33, a draw of
  // 33,333.33 ÷ 0.8 = 41,666.66 (the solver's cent, as D2-retired), taxed
  // at the flat 20%: 8,333.33. The draw covers the RMD, a whole year's (the
  // law sizes it from last Dec 31's balance and never prorates it):
  // 1,000,000 ÷ 24.1 = 41,493.78 (Pub 590-B Table II, owner 78, spouse 65).
  it("engine/EN3 [ENG-04] year 0 with nobody paid is a retirement year: 33,333.33 spent, a 41,666.66 draw, the RMD 41,493.78, tax 8,333.33", () => {
    const y0 = retiredRow(
      years({ decumulationAnnualExpenses: 40_000, retirementYear: 2026 }),
      2026,
    );
    cents(
      {
        spending: y0.projectedExpenses,
        draw: y0.totalWithdrawal,
        rmd: y0.rmdAmount,
        tax: y0.taxCost,
      },
      { spending: 33_333.33, draw: 41_666.66, rmd: 41_493.78, tax: 8_333.33 },
    );
  });

  // It is warned that the whole projection is retired; a year-0 retiree
  // with work months in year 0 works part of it (UD-02), so it isn't. Pay
  // with no work months is left out of a retirement year, so that one is.
  it("engine/EN3-warning [ENG-04] only a projection retired from year 0 with none of it worked is warned it is all retirement", () => {
    const warned = (overrides: Parameters<typeof household>[1]) =>
      noteTexts(
        calculateProjection(
          household(IRA(), { retirementYear: 2026, ...overrides }),
        ).warnings,
      ).some((w) => w.includes("entire projection"));
    expect(warned({})).toBe(true);
    expect(warned({ currentSalary: 100_000 })).toBe(true);
    expect(
      warned({ currentSalary: 100_000, retirementYearWorkMonths: { 1: 4 } }),
    ).toBe(false);
  });
});

describe("answer key: a paid year-0 retirement split at the job's end month (Q-EN3-YEAR0-SPLIT)", () => {
  // Retirement year 2026 = year 0. As of March 7, year 0 has 10 months left,
  // March–December. The job ends June 30, so the payload sends year 0's work
  // months inside those 10: March–June, 4. The year then runs as D3's split
  // year from the as-of date: 4 work months paid, then 6 retired months,
  // July–December, that spend and draw. Pay 120,000 × 4/12 = 40,000 (not
  // drawn). Spending 40,000 × 6/12 = 20,000.
  const split = (overrides: Parameters<typeof household>[1] = {}) =>
    years(
      {
        ...WORKING,
        currentSalary: 120_000,
        retirementYear: 2026,
        decumulationAnnualExpenses: 40_000,
        retirementYearWorkMonths: { 1: 4 },
        ...overrides,
      },
      IRA(),
      bands(60_000),
    );
  const shares = (ys: EngineYearProjection[]) => {
    const y = retiredRow(ys, 2026);
    return {
      share: y.proRateFraction ?? 1,
      pay: y.workPay?.total ?? 0,
      spending: y.projectedExpenses,
    };
  };
  it("engine/Y0-split [ENG-04] year 0 is retired: 4 work months paid 40,000, 6 retired months spend 20,000", () => {
    cents(shares(split()), { share: 0.5, pay: 40_000, spending: 20_000 });
  });

  // The RMD is the year's whole one (decision D5 takes it in a working year
  // too): Ann 78, Bo 65, Table II, 1,000,000 ÷ 24.1 = 41,493.78. It covers
  // the 20,000 need, so the draw is the RMD. Brackets 10% to 60,000, then
  // 30%, no deduction; the draw's tax stacks on the whole year's wages:
  // the 40,000 of March–June and the 20,000 of January–February,
  // 120,000 × 6/12 = 60,000:
  // (6,000 + 30% × (101,493.78 − 60,000)) − 6,000 = 12,448.13.
  it("engine/Y0-split-rmd [ENG-04] the year's whole RMD, 41,493.78, is the draw, its tax stacked on the whole year's wages: 12,448.13", () => {
    const y = retiredRow(split(), 2026);
    cents(
      { rmd: y.rmdAmount, draw: y.totalTraditionalWithdrawal, tax: y.taxCost },
      { rmd: 41_493.78, draw: 41_493.78, tax: 12_448.13 },
    );
  });

  // As of January 10 (day ≤ 15) year 0 has all 12 months left, and the job's
  // January–June are its 6 work months: pay 120,000 × 6/12 = 60,000,
  // spending 40,000 × 6/12 = 20,000. No cliff at January 15: the pay counts
  // as it does from January 16 on.
  it("engine/Y0-split-january [ENG-04] as of January 10, 6 work months paid 60,000, 6 retired months spend 20,000", () => {
    const y = split({
      asOfDate: new Date(2026, 0, 10),
      retirementYearWorkMonths: { 1: 6 },
    });
    cents(shares(y), { share: 0.5, pay: 60_000, spending: 20_000 });
  });

  // The work months save as a working year does, at their share (D3): Bo's
  // 401(k) of 20,000 a year with no job's schedule puts in 20,000 × 4/12 =
  // 6,666.67, and the 10% match on the 120,000 salary 12,000 × 4/12 =
  // 4,000.
  const savingYear = () => {
    const bo401k = withAccountId(acct("Bo 401k", "401k", 0, 2));
    return retiredRow(
      years(
        {
          ...WORKING,
          currentSalary: 120_000,
          retirementYear: 2026,
          decumulationAnnualExpenses: 40_000,
          retirementYearWorkMonths: { 2: 4 },
          contributionSpecs: [
            {
              category: "401k",
              name: "Bo 401k",
              method: "fixed_annual",
              value: 20_000,
              salaryFraction: 0,
              baseAnnual: 20_000,
              taxTreatment: "pre_tax",
              personId: 2,
              allocationPriority: 0,
              contributionScaling: "fixed_amount",
              contributionAccountId: 7,
              account: paysInto(bo401k),
            },
          ],
          employerMatchRateByCategory: {
            "401k": 0.1,
            "403b": 0,
            hsa: 0,
            ira: 0,
            brokerage: 0,
          },
        },
        [acct("Bo IRA", "ira", 1_000_000, 2), bo401k],
      ),
      2026,
    );
  };
  it("engine/Y0-split-saving [ENG-04] 4 work months put in 6,666.67, matched 4,000", () => {
    const y = savingYear();
    cents(y.workContributions ?? { employee: 0, employer: 0 }, {
      employee: 6_666.67,
      employer: 4_000,
    });
  });

  // The row records the work months' saving as a working year's row does:
  // Bo's 401(k) part and its slice hold the 6,666.67 and the 4,000 match,
  // and the row states the work months' share of the year, 4/12 (March–June
  // of the 10 months left; the spending share is the other 6/12).
  it("engine/Y0-split-saving-record [ENG-04] Bo's 401(k) records 6,666.67 put in and 4,000 matched; the work share is 4/12", () => {
    const y = savingYear();
    const part = y.individualAccountBalances.find((r) => r.name === "Bo 401k");
    const slice = y.sliceTotals.find((s) => s.category === "401k");
    cents(
      {
        part: part?.contribution ?? 0,
        partMatch: part?.employerMatch ?? 0,
        slice: slice?.contribution ?? 0,
        sliceMatch: slice?.employerMatch ?? 0,
        workShare: y.workShare ?? 0,
      },
      {
        part: 6_666.67,
        partMatch: 4_000,
        slice: 6_666.67,
        sliceMatch: 4_000,
        workShare: 4 / 12,
      },
    );
  });

  // A Portfolio brokerage row of 12,000 a year that continues after
  // retirement, as of March 7 (10 months left): the 4 work months save
  // 12,000 × 4/12 = 4,000 into the balance, and the 6 retired months report
  // 12,000 × 6/12 = 6,000 (never added to balances). The months before the
  // plan count neither. The part records the plan's 10,000, all of it the
  // row's own money.
  it("engine/Y0-split-portfolio-row [ENG-04] a continuing Portfolio row saves 4,000 in the work months and reports 6,000: the part records 10,000", () => {
    const boBrokerage = withAccountId({
      ...acct("Bo brokerage", "brokerage", 0, 2, "afterTax"),
      parentCategory: "Portfolio",
    });
    const y = retiredRow(
      years(
        {
          ...WORKING,
          currentSalary: 120_000,
          retirementYear: 2026,
          decumulationAnnualExpenses: 40_000,
          retirementYearWorkMonths: { 2: 4 },
          contributionSpecs: [
            {
              category: "brokerage",
              name: "Bo brokerage",
              method: "fixed_annual",
              value: 12_000,
              salaryFraction: 0,
              baseAnnual: 12_000,
              taxTreatment: "after_tax",
              personId: 2,
              allocationPriority: 0,
              contributionScaling: "fixed_amount",
              parentCategory: "Portfolio",
              retirementBehavior: "continues_after_retirement",
              contributionAccountId: 8,
              account: paysInto(boBrokerage),
            },
          ],
        },
        [acct("Bo IRA", "ira", 1_000_000, 2), boBrokerage],
      ),
      2026,
    );
    const slice = y.sliceTotals.find((s) => s.category === "brokerage");
    cents(
      {
        saved: y.workContributions?.employee ?? 0,
        reported: y.brokerageContribution,
        contribution: slice?.contribution ?? 0,
        intentional: slice?.intentionalContribution ?? 0,
        balance: slice?.balance ?? 0,
      },
      {
        saved: 4_000,
        reported: 6_000,
        contribution: 10_000,
        intentional: 10_000,
        balance: 4_000,
      },
    );
  });

  // The whole tax year later years read (IRMAA two years on): the months
  // before the plan were worked too, so the wages run at their work months'
  // rate over them, and the draws stand as they are. As of October 1 (3
  // months left), Ann works October–November at 290,000 a year: 48,333.33
  // of wages, January–November 290,000 × 11/12 = 265,833.33. No spending,
  // no tax, Bo's IRA only (no RMD). 2028 reads 265,833.33: over 218,000,
  // the first MFJ tier, 1,148.40 a person (CMS26), 2,296.80 (the whole
  // year's 290,000 would be the second tier, 5,769.60).
  it("engine/Y0-split-record [RET-16] 2028 reads year 0's wages over January–November, 265,833.33: 2,296.80", () => {
    const ys = years(
      {
        ...WORKING,
        currentSalary: 290_000,
        retirementYear: 2026,
        decumulationAnnualExpenses: 0,
        asOfDate: new Date(2026, 9, 1),
        retirementYearWorkMonths: { 1: 2 },
      },
      [acct("Bo IRA", "ira", 2_000_000, 2)],
      taxRates({
        taxBrackets: [{ threshold: 0, baseWithholding: 0, rate: 0 }],
        standardDeduction: undefined,
      }),
    );
    cents({ y2028: retiredRow(ys, 2028).irmaaCost }, { y2028: 2_296.8 });
  });

  // Each earner's months before the plan run at their own pay's rate. As of
  // April 1 (9 months left, January–March before the plan), Ann works
  // April–November at 240,000 a year, 160,000, and Bo April–June at
  // 120,000, 30,000. Ann's year is January–November, 160,000 × 11/8 =
  // 220,000; Bo's January–June, 30,000 × 6/3 = 60,000: 280,000. 2028 reads
  // it: over 274,000, the second MFJ tier, 5,769.60 (the household's
  // 190,000 × 11/8 = 261,250 would be the first, 2,296.80).
  it("engine/Y0-split-record-two-earners [RET-16] 2028 reads each earner's own year 0: 220,000 + 60,000 = 280,000, 5,769.60", () => {
    const ys = years(
      {
        ...WORKING,
        currentSalary: 360_000,
        salaryByPerson: { 1: 240_000, 2: 120_000 },
        retirementYear: 2026,
        decumulationAnnualExpenses: 0,
        asOfDate: new Date(2026, 3, 1),
        retirementYearWorkMonths: { 1: 8, 2: 3 },
      },
      [acct("Bo IRA", "ira", 2_000_000, 2)],
      taxRates({
        taxBrackets: [{ threshold: 0, baseWithholding: 0, rate: 0 }],
        standardDeduction: undefined,
      }),
    );
    cents({ y2028: retiredRow(ys, 2028).irmaaCost }, { y2028: 5_769.6 });
  });

  // A first job starting in year 0 is worked from its start only. As of
  // April 1, Ann works April–November at 300,000 a year: 200,000. Her job
  // started February 1, so her year is February–November, 200,000 × 10/8 =
  // 250,000: over 218,000, the first MFJ tier, 2,296.80 (January–November,
  // 275,000, would be the second, 5,769.60). A job starting June 1 has no
  // months before the plan: June–November, 150,000, under 218,000: none.
  it("engine/Y0-split-record-job-start [RET-16] a first job starting in year 0 counts from its start: 250,000, 2,296.80; from June, 150,000, none", () => {
    const irmaa2028 = (start: string, months: number) =>
      retiredRow(
        years(
          {
            ...WORKING,
            currentSalary: 300_000,
            retirementYear: 2026,
            decumulationAnnualExpenses: 0,
            asOfDate: new Date(2026, 3, 1),
            retirementYearWorkMonths: { 1: months },
            salaryPersonId: 1,
            jobs: planJobs({ 1: { pay: 300_000, start, end: "2026-11-30" } }),
          },
          [acct("Bo IRA", "ira", 2_000_000, 2)],
          taxRates({
            taxBrackets: [{ threshold: 0, baseWithholding: 0, rate: 0 }],
            standardDeduction: undefined,
          }),
        ),
        2028,
      ).irmaaCost;
    cents(
      {
        february: irmaa2028("2026-02-01", 8),
        june: irmaa2028("2026-06-01", 8),
      },
      { february: 2_296.8, june: 0 },
    );
  });
});
