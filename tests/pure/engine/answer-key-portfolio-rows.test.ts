/**
 * Answer key, Portfolio rows in and after the retirement year: a pay-following
 * row carried into retirement, and a continuing row over its limit in a part
 * year. The household is in `answer-key-behaviors.test.ts`'s docblock.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import { planJobs } from "../fixtures/plan-jobs";
import { capsFromBaseLimits } from "../../helpers/irs-limit-caps";
import { capEffectiveContribs } from "@/lib/pure/contributions/cap-pass";
import { withLeftThisYear } from "@/lib/pure/contributions/cap-request";
import { retiredRow, WORKING, years } from "./answer-key-behaviors-helpers";

describe("answer key: a pay-following Portfolio row carries its last paid year's money into retirement (decision Q-PAY-ROW-RETIRE)", () => {
  // Ann's Portfolio brokerage row: 12,000 a year in 2026 money, following her
  // pay. Pay rises 10% a year; a row with no pay to follow grows 2% a year.
  function reported(
    overrides: Parameters<typeof household>[1],
    year: number,
    row: Partial<ContributionSpec> = {},
  ) {
    const brokerage = withAccountId({
      ...acct("Ann brokerage", "brokerage", 0, 1, "afterTax"),
      parentCategory: "Portfolio",
    });
    const spec: ContributionSpec = {
      category: "brokerage",
      name: "Ann brokerage",
      method: "fixed_annual",
      value: 12_000,
      salaryFraction: 0,
      baseAnnual: 12_000,
      taxTreatment: "after_tax",
      personId: 1,
      allocationPriority: 0,
      parentCategory: "Portfolio",
      retirementBehavior: "continues_after_retirement",
      contributionAccountId: 8,
      account: paysInto(brokerage),
      ...row,
    };
    const ys = years(
      {
        currentSalary: 180_000,
        salaryByPerson: { 1: 60_000, 2: 120_000 },
        salaryGrowthRate: 0.1,
        limitGrowthRate: 0.02,
        retirementYear: 2028,
        decumulationAnnualExpenses: 40_000,
        contributionSpecs: [spec],
        ...overrides,
      },
      [acct("Bo IRA", "ira", 1_000_000, 2), brokerage],
    );
    return (
      retiredRow(ys, year).individualAccountBalances.find(
        (r) => r.name === "Ann brokerage",
      )?.contribution ?? 0
    );
  }

  // Her last paid year, 2027, saves 12,000 × 1.1 = 13,200. 2028 reports
  // 13,200 × 1.02 = 13,464, and 2029 13,464 × 1.02 = 13,733.28 (from the base,
  // 2028 would be 12,000 × 1.02² = 12,484.80).
  it("engine/F11-carried [ENG-43] 13,200 in the last paid year: 13,464 in 2028, 13,733.28 in 2029", () => {
    cents(
      { y2028: reported({}, 2028), y2029: reported({}, 2029) },
      { y2028: 13_464, y2029: 13_733.28 },
    );
  });

  // Ann stops after 2027 and the household retires in 2029. Her own last paid
  // year is 2027: 13,200 × 1.02² = 13,733.28 in 2029. Her tracked pay grows on
  // to 2028 (12,000 × 1.21 = 14,520), but nobody pays it.
  it("engine/F11-own-last-year [ENG-43] an earner who stopped earlier carries her own last paid year: 13,733.28", () => {
    cents(
      reported(
        {
          retirementYear: 2029,
          jobs: planJobs({ 1: { pay: 60_000, end: 2027 } }),
        },
        2029,
      ),
      13_733.28,
    );
  });

  // Both work January–March 2028, the retirement year, at 2028's pay: the row
  // is 12,000 × 1.1² = 14,520 a year. The work months save 14,520 × 3/12 =
  // 3,630 and the retired months report 14,520 × 9/12 = 10,890: 14,520 in all.
  it("engine/F11-split [ENG-43] a split retirement year reports 14,520, its work and retired months at one yearly amount", () => {
    cents(reported({ retirementYearWorkMonths: { 1: 3, 2: 3 } }, 2028), 14_520);
  });

  // Only Bo works in 2028, January–June. Ann's job has no end date, but she has
  // no work months, so her last paid year is 2027: 2029 reports 13,200 × 1.02² =
  // 13,733.28, whether her months are left out or 0.
  it("engine/F11-split-other [ENG-43] an earner with no work months in the split year carries the year before: 13,733.28", () => {
    cents(
      {
        leftOut: reported({ retirementYearWorkMonths: { 2: 6 } }, 2029),
        zero: reported({ retirementYearWorkMonths: { 1: 0, 2: 6 } }, 2029),
      },
      { leftOut: 13_733.28, zero: 13_733.28 },
    );
  });

  // A joint row (no owner) follows the household's pay: 198,000 ÷ 180,000 =
  // 1.1 in 2027, so 2028 reports 13,464 too. A row that keeps its dollars
  // stays at 12,000. Retired since 2013, Ann has no paid year in the plan:
  // 2028 reports 12,000 × 1.02² = 12,484.80.
  it("engine/F11-others [ENG-43] a joint row carries 13,464, a fixed-dollar row keeps 12,000, a retired start grows from its base to 12,484.80", () => {
    cents(
      {
        joint: reported({}, 2028, { personId: null }),
        fixed: reported({}, 2028, { contributionScaling: "fixed_dollars" }),
        retiredStart: reported({ retirementYear: 2013 }, 2028),
      },
      { joint: 13_464, fixed: 12_000, retiredStart: 12_484.8 },
    );
  });
});

describe("answer key: a continuing Portfolio row over its limit in a part year (decision C4)", () => {
  // Bo's Portfolio IRA row continues after retirement: configured 10,000 a
  // year, capped at the 7,000 IRA limit (no catch-up, no limit growth unless
  // a case says so). Its money over the limit is reported to the Portfolio
  // brokerage. The limit is the calendar year's: the retired months take
  // what is left of the year's capped money after what the row held before
  // them, at most the configured money over them.
  const boPortfolio = (category: "ira" | "brokerage", parent = "Portfolio") =>
    withAccountId({
      ...acct(
        `Bo ${parent} ${category}`,
        category,
        0,
        2,
        category === "ira" ? "taxFree" : "afterTax",
      ),
      parentCategory: parent,
    });
  const iraRow = (
    ira: ReturnType<typeof boPortfolio>,
    over: Partial<ContributionSpec> = {},
  ): ContributionSpec => ({
    category: "ira",
    name: "Bo Portfolio ira",
    method: "fixed_annual",
    value: 7_000,
    salaryFraction: 0,
    baseAnnual: 7_000,
    configured: { value: 10_000, baseAnnual: 10_000 },
    taxTreatment: "tax_free",
    personId: 2,
    allocationPriority: 0,
    contributionScaling: "fixed_dollars",
    parentCategory: "Portfolio",
    retirementBehavior: "continues_after_retirement",
    contributionAccountId: 9,
    account: paysInto(ira),
    ...over,
  });
  const noCatchUp = capsFromBaseLimits({
    baseLimits: {
      "401k": 23_500,
      "403b": 23_500,
      hsa: 4_300,
      ira: 7_000,
      brokerage: 0,
    },
    currentAge: 78,
  });
  /** Year `year`'s money each Portfolio part records: the IRA's, the
   *  brokerage's (the money over the limit) and, with `others`, the IRA
   *  parts of those rows too. */
  function recorded(
    overrides: Parameters<typeof household>[1],
    year: number,
    row: Partial<ContributionSpec> = {},
    others: (
      ira: ReturnType<typeof boPortfolio>,
    ) => ContributionSpec[] = () => [],
  ) {
    const ira = boPortfolio("ira");
    const retirementIra = boPortfolio("ira", "Retirement");
    const brokerage = boPortfolio("brokerage");
    const y = years(
      {
        salaryPersonId: 2,
        decumulationAnnualExpenses: 40_000,
        irsLimitCaps: noCatchUp,
        contributionSpecs: [iraRow(ira, row), ...others(retirementIra)],
        ...overrides,
      },
      [acct("Bo IRA", "ira", 1_000_000, 2), ira, retirementIra, brokerage],
    ).find((r) => r.year === year)!;
    const part = (name: string) =>
      y.individualAccountBalances.find((r) => r.name === name)?.contribution ??
      0;
    return {
      ira: part("Bo Portfolio ira") + part("Bo Retirement ira"),
      brokerage: part("Bo Portfolio brokerage"),
    };
  }

  // Bo retires in 2027 after 3 work months. The work months save as a
  // working year: min(7,000, 10,000 × 3/12) = 2,500 to the IRA, none over.
  // The 9 retired months take what is left of the year's 7,000:
  // min(10,000 × 9/12, 7,000 − 2,500) = 4,500, and
  // 10,000 × 9/12 − 4,500 = 3,000 is over. The IRA records 7,000 for the
  // year, the brokerage 3,000.
  it("engine/C4-decum-split [ENG-05] 3 work months save 2,500; the 9 retired months report 4,500 to the IRA and 3,000 over: 7,000 for the year", () => {
    cents(
      recorded(
        {
          ...WORKING,
          retirementYear: 2027,
          retirementYearWorkMonths: { 2: 3 },
        },
        2027,
      ),
      { ira: 7_000, brokerage: 3_000 },
    );
  });

  // A working year 0 as of April 1 (9 months left): the 3 months before the
  // plan held min(7,000, 10,000 × 3/12) = 2,500 of the year's limit, so the 9
  // months save min(10,000 × 9/12, 7,000 − 2,500) = 4,500 to the IRA and
  // 7,500 − 4,500 = 3,000 is over. Retired since 2013, Bo has no pay in 2026,
  // so his IRA takes nothing (IRC § 219(b)(1)(B)) and all 7,500 is over.
  it("engine/C4-decum-y0 [ENG-05] year 0 as of April 1 saves 4,500 to the IRA and 3,000 over at work, 0 and 7,500 retired since 2013", () => {
    const asOf = { asOfDate: new Date(2026, 3, 1) };
    cents(recorded(asOf, 2026), { ira: 0, brokerage: 7_500 });
    cents(recorded({ ...asOf, ...WORKING }, 2026), {
      ira: 4_500,
      brokerage: 3_000,
    });
  });

  // Bo earns 12,000 a year and retires in 2027 after 3 work months: 3,000 of
  // pay in the year. The work months save min(7,000, 10,000 × 3/12) = 2,500.
  // An IRA takes at most the year's pay (IRC § 219(b)(1)(B)), so the 9 retired
  // months take 3,000 − 2,500 = 500, and 7,500 − 500 = 7,000 is over. 2028 has
  // no pay: 0 to the IRA, 10,000 over.
  it("engine/IRA-retired-pay [LIM-11] a retirement year's IRA takes at most its 3,000 of pay, and the year after takes nothing", () => {
    const retiring = {
      ...WORKING,
      currentSalary: 12_000,
      salaryByPerson: { 2: 12_000 },
      retirementYear: 2027,
      retirementYearWorkMonths: { 2: 3 },
    };
    cents(recorded(retiring, 2027), { ira: 3_000, brokerage: 7_000 });
    cents(recorded(retiring, 2028), { ira: 0, brokerage: 10_000 });
    // His job's 12,000 of other pay is wages, not IRA pay, as in a working year.
    const jobs = planJobs({
      2: { pay: 12_000, otherWages: 12_000, end: "2027-03-31" },
    });
    cents(recorded({ ...retiring, jobs }, 2027), {
      ira: 3_000,
      brokerage: 7_000,
    });
  });

  // Bo's job ended before the plan starts on April 1, 2026, after paying him
  // 6,000 this year, and he has no other. The months before the plan held
  // min(7,000, 10,000 × 3/12) = 2,500 of the IRA's room, which is his pay, so
  // the 9 retired months take 6,000 − 2,500 = 3,500 and 4,000 is over.
  it("engine/IRA-ended-pay [LIM-11] an ended job's 6,000 this year leaves a retired year 0's IRA 3,500", () => {
    cents(
      recorded(
        {
          asOfDate: new Date(2026, 3, 1),
          firstYearWagesBefore: { 2: 6_000 },
        },
        2026,
      ),
      { ira: 3_500, brokerage: 4_000 },
    );
  });

  // Bo's Portfolio 401(k) row at a job: 30,000 a year against a 23,500 limit
  // (no catch-up). Year 0 as of April 1 is retired, with no pay in it. The 3
  // months before the plan held min(23,500, 30,000 × 3/12) = 7,500 of the
  // limit, so the 9 months report min(22,500, 23,500 − 7,500) = 16,000 and
  // 6,500 is over: 23,500 to the 401(k) for the year.
  it("engine/C4-decum-401k [ENG-05] a retired year 0's 401(k) row keeps the 7,500 it held before the plan: 16,000 and 6,500 over", () => {
    const k401 = withAccountId({
      ...acct("Bo Portfolio 401k", "401k", 0, 2, "taxFree"),
      parentCategory: "Portfolio",
    });
    const brokerage = boPortfolio("brokerage");
    const y = retiredRow(
      years(
        {
          asOfDate: new Date(2026, 3, 1),
          decumulationAnnualExpenses: 40_000,
          irsLimitCaps: noCatchUp,
          contributionSpecs: [
            iraRow(boPortfolio("ira"), {
              category: "401k",
              name: "Bo Portfolio 401k",
              value: 23_500,
              baseAnnual: 23_500,
              configured: { value: 30_000, baseAnnual: 30_000 },
              employer: { jobId: 30, payShare: 1 },
              account: paysInto(k401),
            }),
          ],
        },
        [acct("Bo IRA", "ira", 1_000_000, 2), k401, brokerage],
      ),
      2026,
    );
    const part = (name: string) =>
      y.individualAccountBalances.find((r) => r.name === name)?.contribution ??
      0;
    cents(
      {
        k401: part("Bo Portfolio 401k"),
        brokerage: part("Bo Portfolio brokerage"),
      },
      { k401: 16_000, brokerage: 6_500 },
    );
  });

  // Limits grow 3% a year; the row keeps its dollars (fixed_dollars). Bo
  // retires in 2031 (year 5) after 3 work months. The year's IRA limit is
  // 7,000 × 1.03^5 = 8,114.92 (to the cent). The work months save
  // min(8,114.92, 10,000 × 3/12) = 2,500. The 9 retired months take
  // min(10,000 × 9/12, 8,114.92 − 2,500) = 5,614.92, and
  // 7,500 − 5,614.92 = 1,885.08 is over. The IRA records 8,114.92.
  it("engine/C4-decum-growth [ENG-05] a split year 5 at 3% limit growth: the retired months take 5,614.92 of the year's 8,114.92 limit, 1,885.08 over", () => {
    cents(
      recorded(
        {
          ...WORKING,
          retirementYear: 2031,
          projectionEndYear: 2032,
          retirementYearWorkMonths: { 2: 3 },
          limitGrowthRate: 0.03,
        },
        2031,
      ),
      { ira: 8_114.92, brokerage: 1_885.08 },
    );
  });

  // Bo also has a Retirement IRA row of 7,000 that stops at his retirement.
  // The two rows share his 7,000 IRA limit: configured 17,000, each kept at
  // 7,000/17,000 of its money, 2,882.35 and 4,117.65 (the cap pass's
  // figures, which the specs carry). 2027, 3 work months: the Retirement
  // row saves min(2,882.35, 7,000 × 3/12) = 1,750, the Portfolio row
  // min(4,117.65, 10,000 × 3/12) = 2,500. The 9 retired months take what the
  // year's 7,000 leaves after both rows' money: min(7,500, 7,000 − 1,750 −
  // 2,500) = 2,750, and 7,500 − 2,750 = 4,750 is over. The year's IRA money
  // is 1,750 + 2,500 + 2,750 = 7,000, the limit.
  it("engine/C4-decum-shared [ENG-05] a shared IRA limit: the retired months take the 2,750 both rows leave, the year's IRA money 7,000, 4,750 over", () => {
    cents(
      recorded(
        {
          ...WORKING,
          retirementYear: 2027,
          retirementYearWorkMonths: { 2: 3 },
        },
        2027,
        { value: 4_117.65, baseAnnual: 4_117.65 },
        (retirementIra) => [
          iraRow(retirementIra, {
            name: "Bo Retirement ira",
            value: 2_882.35,
            baseAnnual: 2_882.35,
            configured: { value: 7_000, baseAnnual: 7_000 },
            parentCategory: "Retirement",
            retirementBehavior: "stops_at_owner_retirement",
            contributionAccountId: 10,
          }),
        ],
      ),
      { ira: 7_000, brokerage: 4_750 },
    );
  });

  // A family HSA limit of 8,000 that Ann and Bo share (married, family
  // coverage, no catch-up). Bo's Retirement HSA row of 8,000 stops at his
  // retirement; Ann's Portfolio HSA row of 8,000 continues. Each is kept at
  // 4,000 (the cap pass's figures). Ann stopped work in 2026; Bo retires in
  // 2027 after 3 work months, which save min(8,000, 8,000 × 3/12) = 2,000 of
  // his row and none of Ann's (she is away). Her 9 retired months take what
  // the year's family limit leaves: min(8,000 × 9/12, 8,000 − 2,000) =
  // 6,000, none over. The year's HSA money is 8,000, the limit.
  it("engine/C4-decum-family [ENG-05] a shared family HSA limit: Ann's retired months take the 6,000 Bo's work months leave, none over", () => {
    const hsa = (name: string, personId: number, parentCategory: string) =>
      withAccountId({
        ...acct(name, "hsa", 0, personId, "hsa"),
        parentCategory,
      });
    const annHsa = hsa("Ann Portfolio hsa", 1, "Portfolio");
    const boHsa = hsa("Bo Retirement hsa", 2, "Retirement");
    const brokerage = boPortfolio("brokerage");
    const hsaRow = (
      account: ReturnType<typeof hsa>,
      over: Partial<ContributionSpec>,
    ): ContributionSpec =>
      iraRow(boPortfolio("ira"), {
        category: "hsa",
        value: 4_000,
        baseAnnual: 4_000,
        configured: { value: 8_000, baseAnnual: 8_000 },
        taxTreatment: "hsa",
        hsaCoverageType: "family",
        account: paysInto(account),
        ...over,
      });
    const y = years(
      {
        ...WORKING,
        currentSalary: 180_000,
        salaryByPerson: { 1: 60_000, 2: 120_000 },
        jobs: planJobs({ 1: { pay: 60_000, end: 2026 } }),
        retirementYear: 2027,
        retirementYearWorkMonths: { 2: 3 },
        decumulationAnnualExpenses: 40_000,
        irsLimitCaps: capsFromBaseLimits({
          baseLimits: { hsa: 8_000 },
          currentAge: 78,
        }),
        contributionSpecs: [
          hsaRow(annHsa, { name: "Ann Portfolio hsa", personId: 1 }),
          hsaRow(boHsa, {
            name: "Bo Retirement hsa",
            parentCategory: "Retirement",
            retirementBehavior: "stops_at_owner_retirement",
            contributionAccountId: 10,
          }),
        ],
      },
      [acct("Bo IRA", "ira", 1_000_000, 2), annHsa, boHsa, brokerage],
    ).find((r) => r.year === 2027)!;
    const part = (name: string) =>
      y.individualAccountBalances.find((r) => r.name === name)?.contribution ??
      0;
    cents(
      {
        ann: part("Ann Portfolio hsa"),
        bo: part("Bo Retirement hsa"),
        brokerage: part("Bo Portfolio brokerage"),
      },
      { ann: 6_000, bo: 2_000, brokerage: 0 },
    );
  });

  // Under its limit (5,000 a year): 3 work months save 1,250, the 9 retired
  // months report 5,000 × 9/12 = 3,750, none over.
  it("engine/C4-decum-under [ENG-05] a row under its limit reports its share of the year, none over", () => {
    cents(
      recorded(
        {
          ...WORKING,
          retirementYear: 2027,
          retirementYearWorkMonths: { 2: 3 },
        },
        2027,
        { value: 5_000, baseAnnual: 5_000, configured: undefined },
      ),
      { ira: 5_000, brokerage: 0 },
    );
  });

  // Ann stopped work in 2026; Bo retires in 2027 after 3 work months. Ann's
  // Portfolio brokerage row of 12,000 a year follows pay (a brokerage's
  // scaling) and continues after retirement. Ann is away in 2027's work
  // months, so they save none of it; the 9 retired months report
  // 12,000 × 9/12 = 9,000 (no limit growth, and with no wages a row that
  // follows pay grows with the limits). No IRS limit, so none over.
  it("engine/C4-decum-away [ENG-05] an earner away in the split year: her continuing brokerage row reports 9,000 for the retired months", () => {
    const annBrokerage = withAccountId({
      ...acct("Ann brokerage", "brokerage", 0, 1, "afterTax"),
      parentCategory: "Portfolio",
    });
    const y = retiredRow(
      years(
        {
          ...WORKING,
          currentSalary: 180_000,
          salaryByPerson: { 1: 60_000, 2: 120_000 },
          jobs: planJobs({ 1: { pay: 60_000, end: 2026 } }),
          retirementYear: 2027,
          retirementYearWorkMonths: { 2: 3 },
          decumulationAnnualExpenses: 40_000,
          contributionSpecs: [
            {
              category: "brokerage",
              name: "Ann brokerage",
              method: "fixed_annual",
              value: 12_000,
              salaryFraction: 0,
              baseAnnual: 12_000,
              taxTreatment: "after_tax",
              personId: 1,
              allocationPriority: 0,
              parentCategory: "Portfolio",
              retirementBehavior: "continues_after_retirement",
              contributionAccountId: 8,
              account: paysInto(annBrokerage),
            },
          ],
        },
        [acct("Bo IRA", "ira", 1_000_000, 2), annBrokerage],
      ),
      2027,
    );
    const part = y.individualAccountBalances.find(
      (r) => r.name === "Ann brokerage",
    );
    cents({ reported: part?.contribution ?? 0 }, { reported: 9_000 });
  });

  // A year-0 retirement, its rows built by the cap pass (capEffectiveContribs
  // on a year's pay, withLeftThisYear on this year's checks). Bo's biweekly
  // job ends June 30: 13 of the year's 26 checks, 7 paid by April 1. The
  // payload sends 3 work months (April–June); the 6 retired months are
  // July–December.
  function year0Split(jobId: number | null) {
    const job = {
      id: 30,
      personId: 2,
      payPeriod: "biweekly" as const,
      startDate: "2020-01-01",
      endDate: "2026-06-30",
      isSpeculative: false,
      anchorPayDate: null,
      bonusMonth: null,
      bonusDayOfMonth: null,
    };
    const pay = { job, salary: 100_000, bonusGross: 0, totalComp: 100_000 };
    const capHousehold = {
      people: [{ id: 2, birthYear: 1961 }],
      limits: { ira_limit: 7_000, ira_catchup_limit: 0 },
      filingStatus: "MFJ",
      taxYear: 2026,
      asOf: new Date(2026, 3, 1),
    };
    const row = {
      id: 1,
      personId: 2,
      jobId,
      performanceAccountId: null,
      accountType: "ira",
      contributionMethod: "fixed_annual" as const,
      contributionValue: "10000",
      taxTreatment: "tax_free",
      employerMatchType: null,
      employerMatchValue: null,
      employerMaxMatchPct: null,
      isPayrollDeducted: false,
      ownership: "individual" as const,
    };
    const capped = capEffectiveContribs([row], {
      ...capHousehold,
      activeJobs: [job],
      jobSalaries: [pay],
    });
    const [spec] = withLeftThisYear(capped, capHousehold, [job], [pay]);
    return recorded(
      {
        ...WORKING,
        asOfDate: new Date(2026, 3, 1),
        retirementYear: 2026,
        retirementYearWorkMonths: { 2: 3 },
      },
      2026,
      {
        value: spec!.cap!.cappedAnnual,
        baseAnnual: spec!.cap!.cappedAnnual,
        configured: { value: 10_000, baseAnnual: spec!.cap!.annual },
        ...(spec!.partYear && { partYear: spec!.partYear }),
      },
    );
  }

  // The row on the job: this year's 13 checks carry 10,000 × 13/26 = 5,000,
  // under the limit, so the 6 left after April 1 put in
  // 5,000 × 6/13 = 2,307.69 in the work months. The checks hold 5,000 of the
  // year's 7,000, so the retired months take min(10,000 × 6/12,
  // 7,000 − 5,000) = 2,000, and 5,000 − 2,000 = 3,000 is over. The IRA
  // records 2,307.69 + 2,000 = 4,307.69, the brokerage 3,000.
  it("engine/C4-decum-y0-split-job [ENG-05] a split year 0 on its job's checks: the retired months take the 2,000 the checks leave, 3,000 over", () => {
    cents(year0Split(30), { ira: 4_307.69, brokerage: 3_000 });
  });

  // A row with no job: a yearly 10,000 spread by month. The 3 months before
  // the plan carry 2,500, the 3 work months min(7,000, 10,000 × 6/12) −
  // 2,500 = 2,500, and the 6 retired months min(10,000 × 6/12,
  // 7,000 − 5,000) = 2,000 to the IRA and 5,000 − 2,000 = 3,000 over. In the
  // plan: IRA 4,500, brokerage 3,000; with the months before it, 10,000.
  it("engine/C4-decum-y0-jobless [ENG-05] a jobless row whose person's job ends in year 0 puts in 10,000 for the year: 4,500 to the IRA and 3,000 over in the plan", () => {
    const y = year0Split(null);
    cents(y, { ira: 4_500, brokerage: 3_000 });
    cents({ year: y.ira + y.brokerage + 2_500 }, { year: 10_000 });
  });
});
