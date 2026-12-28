/**
 * Answer key: a later year's 401(k) money stays within the employer plan's
 * annual-additions limit (IRC 415(c)(1): the lesser of a dollar limit and
 * 100% of that job's pay), as this year's does. Every figure is worked by
 * hand from invented pay and limits: 24,500 of deferrals (402(g)), 8,000 more
 * at 50 (414(v)), 72,000 of additions, no limit growth.
 */
import { describe, expect, it } from "vitest";
import { capSpecMoney } from "@/lib/pure/engine/spec-caps";
import { capAtRoom } from "@/lib/pure/engine/maximize-rows";
import { calculateProjection } from "@/lib/pure/engine";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { buildCategoryRecord } from "@/lib/config/account-types";
import { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import { cents } from "../../fixtures/answer-key";
import { acct, household } from "../fixtures/two-person-household";
import { makeContributionSpec, paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";

const ann401k = withAccountId(acct("Ann 401k", "401k", 0, 1));
const annBrokerage = withAccountId(
  acct("Ann Brokerage", "brokerage", 0, 1, "afterTax"),
);

/** Ann's 401(k) row at a job paying `payShare` of her pay: a fixed `dollars` a year. */
const row = (
  id: number,
  dollars: number,
  employer: ContributionSpec["employer"],
  over: Partial<ContributionSpec> = {},
) =>
  makeContributionSpec({
    contributionAccountId: id,
    account: paysInto(ann401k),
    name: ann401k.name,
    method: "fixed_annual",
    value: dollars,
    baseAnnual: dollars,
    taxTreatment: "pre_tax",
    personId: 1,
    contributionScaling: "fixed_dollars",
    parentCategory: "Retirement",
    ...(employer && { employer }),
    ...over,
  });

const limits = {
  "401k_employee_limit": 24_500,
  "401k_catchup_limit": 8_000,
  "401k_super_catchup_limit": 11_250,
  "401k_total_additions_limit": 72_000,
};

/** 2030, Ann born in `birthYear` and paid `pay` (null: the household tracks no one's pay). */
const year2030 = (
  pay: number | null,
  { birthYear = 1990, employerMoney = 0 } = {},
) => ({
  ctx: { taxYear: 2030, filingStatus: "Single", limits },
  people: [{ id: 1, birthYear }],
  employerMatch: buildCategoryRecord((c) => (c === "401k" ? employerMoney : 0)),
  wagesByPerson: pay === null ? null : new Map([[1, pay]]),
});

/** What each row keeps of its fixed money in 2030. */
const kept = (
  specs: ContributionSpec[],
  year: ReturnType<typeof year2030>,
): number[] =>
  capSpecMoney(
    specs,
    specs.map((s) => s.baseAnnual),
    year,
  ).capped.map((c) => c.cappedAnnual);

describe("answer key: a later year's 415(c) limit", () => {
  it("limits/L415-pay [LIM-06] 24,500 on 12,000 of pay: 12,000, as this year", () => {
    const [own] = kept(
      [row(1, 24_500, { jobId: 5, payShare: 1 })],
      year2030(12_000),
    );
    cents(own!, 12_000);
  });

  it("limits/L415-match [LIM-06] 3,000 of employer money counts in the 12,000: 9,000 of deferrals", () => {
    const [own] = kept(
      [row(1, 24_500, { jobId: 5, payShare: 1 }, { employerShare: 1 })],
      year2030(12_000, { employerMoney: 3_000 }),
    );
    cents(own!, 9_000);
  });

  it("limits/L415-dollars [LIM-06] 60,000 of employer money on 200,000 of pay leaves 12,000 of 72,000", () => {
    // At 40 there is no catch-up. At 50 the 8,000 sits on top (414(v)(3)(A)): 20,000.
    const specs = [
      row(1, 32_500, { jobId: 5, payShare: 1 }, { employerShare: 1 }),
    ];
    const at = (birthYear: number) =>
      kept(specs, year2030(200_000, { birthYear, employerMoney: 60_000 }))[0]!;
    cents({ at40: at(1990), at50: at(1980) }, { at40: 12_000, at50: 20_000 });
  });

  it("limits/L415-jobs [LIM-06] two jobs: 10,000 of pay bounds the small one, the large one takes the room it frees", () => {
    // 40,000 of pay: 10,000 at job 5 and 30,000 at job 6. Each asks 14,000, 28,000 in all, over
    // 24,500. One factor cuts both to 12,250; job 5 can hold 10,000, and its 2,250 goes back to job
    // 6, which asked 14,000: 14,000. 24,000 in all.
    const [small, large] = kept(
      [
        row(1, 14_000, { jobId: 5, payShare: 0.25 }),
        row(2, 14_000, { jobId: 6, payShare: 0.75 }),
      ],
      year2030(40_000),
    );
    cents({ small: small!, large: large! }, { small: 10_000, large: 14_000 });
  });

  it("limits/L415-no-pay [LIM-06] no one's own pay tracked: only the dollar limit holds", () => {
    const specs = [
      row(1, 24_500, { jobId: 5, payShare: 1 }, { employerShare: 1 }),
    ];
    cents(kept(specs, year2030(null))[0]!, 24_500);
    cents(kept(specs, year2030(null, { employerMoney: 60_000 }))[0]!, 12_000);
  });

  it("limits/L415-max [LIM-27] an Auto Maximize row on 12,000 of pay takes 12,000, nothing over", () => {
    const maximize = { weight: 12_000, part: 1 };
    const specs = [row(1, 12_000, { jobId: 5, payShare: 1 }, { maximize })];
    const { capped } = capAtRoom(specs, [12_000], year2030(12_000));
    cents(
      { kept: capped[0]!.cappedAnnual, over: capped[0]!.overBy },
      { kept: 12_000, over: 0 },
    );
  });

  it("limits/L415-max-beside [LIM-27] a row its own job's pay stops leaves the rest to an Auto Maximize row", () => {
    // 100,000 of pay: 12,000 at job 5 and 88,000 at job 6. The fixed 24,500 at job 5 holds 12,000,
    // so 24,500 − 12,000 = 12,500 is left for the Auto Maximize row at job 6.
    const maximize = { weight: 0, part: 1 };
    const specs = [
      row(1, 24_500, { jobId: 5, payShare: 0.12 }),
      row(2, 0, { jobId: 6, payShare: 0.88 }, { maximize }),
    ];
    const { capped } = capAtRoom(specs, [24_500, 0], year2030(100_000));
    cents(
      { fixed: capped[0]!.cappedAnnual, filled: capped[1]!.cappedAnnual },
      { fixed: 12_000, filled: 12_500 },
    );
  });
});

describe("answer key through the engine: pay bounds every year", () => {
  /** What Ann, 36 and paid `pay` a year (flat), puts in `account` in 2027 and 2028. The pay is
   *  named hers by person, or as the household's one earner's (what a one-earner payload sends). */
  const saves = (
    account: typeof ann401k,
    spec: ContributionSpec,
    pay: number,
    whose: { salaryByPerson: { 1: number } } | { salaryPersonId: 1 },
  ) => {
    const result = calculateProjection(
      household([account, annBrokerage], {
        asOfDate: new Date("2026-01-01"),
        currentAge: 36,
        birthYear: 1990,
        perPersonBirthYears: [1990],
        socialSecurityEntries: [
          {
            personId: 1,
            personName: "Ann",
            birthYear: 1990,
            startAge: 70,
            annualAmount: 0,
          },
        ],
        filingStatus: "Single",
        retirementYear: 2030,
        projectionEndYear: 2031,
        currentSalary: pay,
        ...whose,
        irsLimitCaps: {
          filingStatus: "Single",
          limits: { ...limits, ira_limit: 7_500 },
          limitsYear: 2026,
          earlierLimits: [],
          held: [],
          people: [{ id: 1, birthYear: 1990 }],
          accounts: [
            { personId: 1, accountType: spec.category, hsaCoverageType: null },
          ],
        },
        contributionSpecs: [spec],
      }),
    );
    const saved = (year: number) =>
      result.projectionByYear
        .find((r) => r.year === year)!
        .individualAccountBalances.find((a) => a.name === account.name)!
        .contribution;
    return { y2027: saved(2027), y2028: saved(2028) };
  };

  it("limits/L415-ENG [LIM-06] a fixed 24,500 on 12,000 of pay saves 12,000 a year, by person or as the one earner", () => {
    const spec = row(1, 24_500, { jobId: 5, payShare: 1 });
    const want = { y2027: 12_000, y2028: 12_000 };
    const byPerson = { salaryByPerson: { 1: 12_000 } };
    cents(saves(ann401k, spec, 12_000, byPerson), want);
    cents(saves(ann401k, spec, 12_000, { salaryPersonId: 1 }), want);
  });

  it("limits/L219-ENG [LIM-06] a one-earner household's IRA stays within its pay (IRC 219(b)(1)): 5,000 of 7,000", () => {
    const annIra = withAccountId(acct("Ann IRA", "ira", 0, 1));
    const spec = row(1, 7_000, undefined, {
      category: "ira",
      name: annIra.name,
      account: paysInto(annIra),
    });
    cents(saves(annIra, spec, 5_000, { salaryPersonId: 1 }), {
      y2027: 5_000,
      y2028: 5_000,
    });
  });
});

describe("a spec's job and its share of the person's pay", () => {
  const context = {
    perfCategoryMap: new Map<number, string>(),
    perfRetirementBehaviorMap: new Map<number, string>(),
    perfContributionScalingMap: new Map<number, string>(),
    personNameById: new Map([[1, "Ann"]]),
    limits: {},
  };
  const contribution = (id: number, jobId: number | null) => ({
    id,
    personId: 1,
    jobId,
    accountType: "401k" as const,
    subType: null,
    contributionMethod: "fixed_annual" as const,
    contributionValue: "5000",
    taxTreatment: "pre_tax",
    employerMatchType: "none" as const,
    employerMatchValue: null,
    employerMaxMatchPct: null,
    fromBonus: false,
    performanceAccountId: null,
    allocationPriority: 0,
    ownership: "individual" as const,
    capPassed: true as const,
  });
  const job = (id: number) => ({ id, personId: 1, payPeriod: "biweekly" });

  // 80,000 + 20,000 = 100,000 of pay; job 5's limits read 84,000, its other pay included.
  it("each job is a share of the person's pay from them all; taxable other pay counts; no job, no employer", () => {
    const { contributionSpecs } = buildProfileContribData(
      [contribution(1, 5), contribution(2, 6), contribution(3, null)],
      [job(5), job(6)],
      [
        {
          job: { id: 5, personId: 1 },
          salary: 80_000,
          totalComp: 80_000,
          limitPay: 84_000,
        },
        {
          job: { id: 6, personId: 1 },
          salary: 20_000,
          totalComp: 20_000,
          ownRowsOnly: true,
        },
      ],
      context,
    );
    expect(contributionSpecs.map((s) => s.employer)).toEqual([
      { jobId: 5, payShare: 0.84 },
      { jobId: 6, payShare: 0.2 },
      undefined,
    ]);
  });
});
