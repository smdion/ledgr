import { describe, it, expect } from "vitest";
import {
  DEFAULT_CHECKPOINT_SOURCE,
  DEFAULT_SAVINGS_TARGET_SOURCE,
} from "@/lib/config/milestones";
import {
  evaluateMilestones,
  type MilestoneLimit,
} from "@/lib/pure/advice/milestones/milestones";
import {
  atFullYearPay,
  buildMilestoneInput,
  householdLimits,
  limitRoomLeft,
  milestoneHoldings,
  milestoneLimits,
  retirementUnlimitedContributions,
  milestoneProjectionYears,
  milestoneYearFromHistory,
} from "@/lib/pure/advice/milestones/input";
import { calculateEFund } from "@/lib/pure/savings/efund";
import { makeInput, makeYear, PRICES } from "../../../fixtures/milestones";
import { byId } from "./milestones-helpers";

describe("input builders", () => {
  it("maps a history row: retirement vs brokerage, finalized contributions and gain only", () => {
    const row = {
      year: 2025,
      isCurrent: false,
      averageAge: 34,
      netWorthMarket: 320_000,
      portfolioTotal: 215_000,
      portfolioByType: { "401k": 150_000, ira: 30_000, brokerage: 35_000 },
      portfolioByTaxLocation: null,
      // A 10k IRA held under Portfolio: its type's default would say Retirement.
      performanceByParentCategory: {
        Retirement: { endingBalance: 170_000 },
        Portfolio: { endingBalance: 45_000 },
      },
      cash: 25_000,
      grossIncome: 150_000,
      // Employer money included: $25,000 of their own and a $5,000 match.
      perfContributions: 30_000,
      perfGainLoss: 18_000,
      wealthScoreMarket: 1.1,
      fiProgress: 0.16,
      mortgageBalance: 210_000,
      otherLiabilities: 0,
    };
    expect(milestoneYearFromHistory(row)).toMatchObject({
      age: row.averageAge,
      liquid: 240_000,
      cash: 25_000,
      retirement: 170_000,
      brokerage: 45_000,
      contributions: 30_000,
      gain: 18_000,
    });
    expect(milestoneYearFromHistory({ ...row, isCurrent: true })).toMatchObject(
      { contributions: null, gain: null },
    );
    // Ended and not closed: its balances and pay stand, its flows aren't final.
    expect(milestoneYearFromHistory({ ...row, notClosed: true })).toMatchObject(
      {
        isCurrent: false,
        notClosed: true,
        liquid: 240_000,
        grossIncome: 150_000,
        contributions: null,
        gain: null,
      },
    );
    expect(
      milestoneYearFromHistory({ ...row, perfContributions: null }),
    ).toMatchObject({ contributions: null });
    // $32,000 of growth beats the $30,000 that went in, employer money counted once.
    const grew = milestoneYearFromHistory({ ...row, perfGainLoss: 32_000 });
    const input = makeInput();
    const years = [grew, ...input.years.filter((y) => y.isCurrent)];
    expect(
      byId(evaluateMilestones({ ...input, years }), "investmentsSaveHarder"),
    ).toMatchObject({
      reachedYear: 2025,
      headline: "2025: $32,000 growth vs $30,000 saved",
    });
    // The tax-location breakdown (Retirement part only read) comes first.
    expect(
      milestoneYearFromHistory({
        ...row,
        portfolioByTaxLocation: {
          retirement: { preTax: 150_000, taxFree: 30_000, afterTax: 10_000 },
        },
      }),
    ).toMatchObject({ retirement: 190_000, brokerage: 25_000 });
  });

  it("a year with no account breakdown has no retirement/brokerage split, never its type defaults", () => {
    const row = {
      year: 2019,
      isCurrent: false,
      averageAge: 28,
      netWorthMarket: 90_000,
      portfolioTotal: 60_000,
      portfolioByType: { "401k": 50_000, brokerage: 10_000 },
      portfolioByTaxLocation: null,
      performanceByParentCategory: {},
      cash: 30_000,
      grossIncome: 90_000,
      perfContributions: null,
      perfGainLoss: null,
      wealthScoreMarket: 1,
      fiProgress: 0.05,
      mortgageBalance: 0,
      otherLiabilities: 0,
    };
    expect(milestoneYearFromHistory(row)).toMatchObject({
      liquid: 90_000,
      retirement: null,
      brokerage: null,
    });
    // Every account under Portfolio: the data says no Retirement money.
    expect(
      milestoneYearFromHistory({
        ...row,
        performanceByParentCategory: { Portfolio: { endingBalance: 60_000 } },
      }),
    ).toMatchObject({ retirement: 0, brokerage: 60_000 });
    // Nothing invested: nothing to split, so both are 0.
    expect(
      milestoneYearFromHistory({ ...row, portfolioTotal: 0 }),
    ).toMatchObject({ retirement: 0, brokerage: 0 });
  });

  it("projection years hold today's cash flat and stop pay at retirement", () => {
    const years = milestoneProjectionYears(
      [
        {
          year: 2026,
          age: 64,
          phase: "accumulation",
          allAccountsBalance: 1_000_000,
          projectedSalary: 150_000,
          totalEmployee: 30_000,
          totalEmployer: 5_000,
        },
        {
          year: 2027,
          age: 65,
          phase: "decumulation",
          allAccountsBalance: 1_050_000,
        },
      ],
      40_000,
    );
    expect(years).toEqual([
      {
        year: 2026,
        age: 64,
        liquid: 1_040_000,
        salary: 150_000,
        contributions: 35_000,
      },
      {
        year: 2027,
        age: 65,
        liquid: 1_090_000,
        salary: null,
        contributions: null,
      },
    ]);
  });

  it("limits group 401k + 403b per person and count a family HSA once", () => {
    const acct = (
      categoryKey: string,
      employeeContrib: number,
      limit: number,
      totalContrib = employeeContrib,
      parentCategory = "Retirement",
    ) => ({
      categoryKey,
      accountType: categoryKey,
      parentCategory,
      limit,
      employeeContrib,
      limitMoney: {
        contributions: employeeContrib,
        employerMatch: totalContrib - employeeContrib,
      },
      payrollDeductedContrib: 0,
      nonPayrollContrib: 0,
      bonusContrib: 0,
    });
    const people = [
      {
        name: "Pat",
        spouse: true,
        accountTypes: [
          acct("401k", 10_000, 23_500),
          acct("403b", 5_000, 23_500),
          // HSA: the IRS limit counts employer money.
          { ...acct("hsa", 4_000, 8_550, 5_000), hsaCoverageType: "family" },
        ],
      },
      {
        name: "Sam",
        spouse: true,
        accountTypes: [
          // An IRA the household keeps in Portfolio.
          acct("ira", 7_000, 7_000, 7_000, "Portfolio"),
          acct("brokerage", 9_000, 0, 9_000, "Portfolio"),
          acct("brokerage", 3_000, 0, 3_000, "Retirement"),
        ],
      },
    ];
    expect(milestoneLimits(people, [], "MFJ")).toEqual([
      {
        fooStep5: false,
        retirement: true,
        payroll: null,
        checksLeft: null,
        checkRoom: null,
        owner: "Pat",
        label: "401(k)",
        contributed: 15_000,
        limit: 23_500,
      },
      {
        fooStep5: true,
        retirement: true,
        payroll: null,
        checksLeft: null,
        checkRoom: null,
        owner: "Household",
        label: "HSA",
        contributed: 5_000,
        limit: 8_550,
      },
      {
        fooStep5: true,
        retirement: false,
        payroll: null,
        checksLeft: null,
        checkRoom: null,
        owner: "Sam",
        label: "IRA",
        contributed: 7_000,
        limit: 7_000,
      },
    ]);
    // Retirement money with no IRS limit (a retirement brokerage account).
    expect(
      retirementUnlimitedContributions(people.flatMap((p) => p.accountTypes)),
    ).toBe(3_000);
  });

  it("a joint family HSA joins the household HSA limit", () => {
    const acct = (
      categoryKey: string,
      employeeContrib: number,
      limit: number,
      totalContrib = employeeContrib,
      hsaCoverageType: string | null = null,
    ) => ({
      categoryKey,
      accountType: categoryKey,
      parentCategory: "Retirement",
      limit,
      employeeContrib,
      limitMoney: {
        contributions: employeeContrib,
        employerMatch: totalContrib - employeeContrib,
      },
      payrollDeductedContrib: 0,
      nonPayrollContrib: 0,
      bonusContrib: 0,
      hsaCoverageType,
    });
    expect(
      milestoneLimits([], [acct("hsa", 8_000, 8_750, 8_500, "family")], "MFJ"),
    ).toEqual([
      {
        fooStep5: true,
        retirement: true,
        payroll: null,
        checksLeft: null,
        checkRoom: null,
        owner: "Household",
        label: "HSA",
        contributed: 8_500,
        limit: 8_750,
      },
    ]);
    // With a per-person HSA alongside, they share the one household limit.
    expect(
      milestoneLimits(
        [
          {
            name: "Pat",
            spouse: true,
            accountTypes: [acct("hsa", 1_000, 8_750)],
          },
        ],
        [acct("hsa", 7_000, 8_750, 7_000, "family")],
        "MFJ",
      ),
    ).toMatchObject([{ owner: "Household", contributed: 8_000, limit: 8_750 }]);
  });

  it("counts everyone's money beside a joint account once, against the household's limit", () => {
    const ira = (employeeContrib: number, limit: number) => ({
      categoryKey: "ira",
      accountType: "ira",
      parentCategory: "Retirement",
      limit,
      employeeContrib,
      limitMoney: { contributions: employeeContrib, employerMatch: 0 },
      payrollDeductedContrib: 0,
      nonPayrollContrib: employeeContrib,
      bonusContrib: 0,
    });
    const people = [
      { name: "Pat", spouse: true, accountTypes: [ira(7_500, 7_500)] },
      { name: "Sam", spouse: true, accountTypes: [ira(2_000, 7_500)] },
    ];
    // A joint IRA holds one owner's $7,500. The group's household limit is both people's:
    // $15,000, with Pat's and Sam's money in it.
    const joint = { ...ira(1_000, 7_500), householdLimit: 15_000 };
    expect(milestoneLimits(people, [joint], "MFJ")).toMatchObject([
      { owner: "Household", contributed: 10_500, limit: 15_000 },
    ]);
    // The joint card's limit stands where a person's reads higher: a part year's HSA.
    expect(milestoneLimits(people, [ira(1_000, 5_500)], "MFJ")).toMatchObject([
      { owner: "Household", contributed: 10_500, limit: 5_500 },
    ]);
    // With no joint account, each limit is a person's own.
    expect(milestoneLimits(people, [], "MFJ")).toMatchObject([
      { owner: "Pat", contributed: 7_500, limit: 7_500 },
      { owner: "Sam", contributed: 2_000, limit: 7_500 },
    ]);
  });

  it("an ended job's money fills the limit its person still contributes to", () => {
    // $4,000 went into the first job's 401(k), and the second's takes $5,000: $24,500 less
    // $9,000. The first job's HSA has no current contribution, so it makes no row of its own.
    const acct = (
      categoryKey: string,
      limit: number,
      contributions: number,
    ) => ({
      categoryKey,
      accountType: categoryKey,
      parentCategory: "Retirement",
      limit,
      employeeContrib: contributions,
      limitMoney: { contributions, employerMatch: 0 },
      payrollDeductedContrib: 0,
      nonPayrollContrib: 0,
      bonusContrib: 0,
    });
    const ended = (categoryKey: string, limit: number, money: number) => ({
      ...acct(categoryKey, limit, money),
      employeeContrib: 0,
      endedJob: true as const,
    });
    const limits = householdLimits({
      people: [
        {
          person: { id: 1, name: "Sam" },
          accountTypes: [
            ended("401k", 24_500, 4_000),
            ended("hsa", 4_400, 1_000),
            acct("401k", 24_500, 5_000),
          ],
        },
      ],
      jointAccountTypes: [],
      spouses: [],
    });
    expect(limits).toMatchObject([
      { owner: "Sam", label: "401(k)", contributed: 9_000, limit: 24_500 },
    ]);
    expect(limitRoomLeft(limits)).toBe(15_500);
  });

  it("the room left never counts a limit that is over", () => {
    const over = { contributed: 25_000, limit: 24_500 };
    const under = { contributed: 6_000, limit: 7_500 };
    expect(limitRoomLeft([over, under] as MilestoneLimit[])).toBe(1_500);
  });

  it("two self-only HSAs are two limits, not one household limit", () => {
    const hsa = (employeeContrib: number, hsaCoverageType: string | null) => ({
      categoryKey: "hsa",
      accountType: "hsa",
      parentCategory: "Retirement",
      limit: 4_400,
      employeeContrib,
      limitMoney: { contributions: employeeContrib, employerMatch: 0 },
      payrollDeductedContrib: 0,
      nonPayrollContrib: 0,
      bonusContrib: 0,
      hsaCoverageType,
    });
    const people = [
      { name: "Pat", spouse: true, accountTypes: [hsa(4_400, "self_only")] },
      { name: "Sam", spouse: true, accountTypes: [hsa(2_000, "self_only")] },
    ];
    expect(milestoneLimits(people, [], "MFJ")).toMatchObject([
      { owner: "Pat", contributed: 4_400, limit: 4_400 },
      { owner: "Sam", contributed: 2_000, limit: 4_400 },
    ]);
    // Family coverage on either spouse makes it one shared limit (Pub 969)…
    const family = [
      people[0]!,
      {
        name: "Sam",
        spouse: true,
        accountTypes: [{ ...hsa(2_000, "family"), limit: 8_750 }],
      },
    ];
    expect(milestoneLimits(family, [], "MFJ")).toMatchObject([
      { owner: "Household", contributed: 6_400, limit: 8_750 },
    ]);
    // …but only for a married couple.
    expect(milestoneLimits(family, [], "Single")).toHaveLength(2);
  });

  it("only the return's spouses share a family HSA limit: another adult's HSA is their own", () => {
    const hsa = (employeeContrib: number, cover: string, limit: number) => ({
      categoryKey: "hsa",
      accountType: "hsa",
      parentCategory: "Retirement",
      limit,
      employeeContrib,
      limitMoney: { contributions: employeeContrib, employerMatch: 0 },
      payrollDeductedContrib: 0,
      bonusContrib: 0,
      nonPayrollContrib: 0,
      hsaCoverageType: cover,
    });
    const who = (
      name: string,
      account: ReturnType<typeof hsa>,
      spouse = true,
    ) => ({
      name,
      spouse,
      accountTypes: [account],
    });
    const couple = [
      who("Pat", hsa(4_000, "family", 8_750)),
      who("Sam", hsa(3_000, "family", 8_750)),
    ];
    const parent = who("Lee", hsa(2_000, "self_only", 5_400), false);
    expect(milestoneLimits([...couple, parent], [], "MFJ")).toMatchObject([
      { owner: "Household", contributed: 7_000, limit: 8_750 },
      { owner: "Lee", contributed: 2_000, limit: 5_400 },
    ]);
    // The parent's family coverage doesn't make the spouses share.
    const selfOnly = [
      who("Pat", hsa(3_000, "self_only", 4_400)),
      who("Sam", hsa(3_000, "self_only", 4_400)),
    ];
    const familyParent = who("Lee", hsa(2_000, "family", 9_750), false);
    const rows = milestoneLimits([...selfOnly, familyParent], [], "MFJ");
    expect(rows).toHaveLength(3);
  });

  it("holdings shares are of the money whose mix is known", () => {
    expect(
      milestoneHoldings({
        allocation: {
          total: 100,
          unknown: 20,
          rows: [
            { name: "US", value: 60, targetPct: 0.7 },
            { name: "Bonds", value: 20, targetPct: null },
          ],
        },
        cost: { expenseRatio: 0.001, coveredShare: 0.9 },
      }),
    ).toEqual({
      coverage: 0.8,
      knownValue: 80,
      unlinkedValue: 0,
      unlinkedAccountsValue: 0,
      classes: [
        // No holding's mix maps to a class: where its dollars sit isn't known, never $0.
        {
          name: "US",
          share: 0.75,
          targetShare: 0.7,
          taxableValue: undefined,
          shelteredValue: undefined,
        },
        {
          name: "Bonds",
          share: 0.25,
          targetShare: null,
          taxableValue: undefined,
          shelteredValue: undefined,
        },
      ],
      expenseRatio: 0.001,
      costCoverage: 0.9,
      funds: [],
    });
  });

  it("buildMilestoneInput applies Money Guy's savings rate and the mortgage costs", () => {
    const preTaxOnly = (preTax: number) => ({
      preTax,
      taxFree: 0,
      afterTax: 0,
      hsa: 0,
    });
    const account = {
      categoryKey: "401k",
      accountType: "401k",
      limit: 23_500,
      employeeContrib: 15_000,
      limitMoney: { contributions: 15_000, employerMatch: 5_000 },
      payrollDeductedContrib: 0,
      nonPayrollContrib: 0,
      bonusContrib: 0,
      employerMatch: 5_000,
      employerMatchAvailable: 7_500,
      parentCategory: "Retirement",
      taxSides: {
        projected: preTaxOnly(15_000),
        blended: preTaxOnly(15_000),
        ytd: preTaxOnly(10_000),
      },
      soFar: { isEstimated: false, notRecorded: "none" as const },
      views: {
        projected: { employeeContrib: 15_000, totalContrib: 20_000 },
        blended: { employeeContrib: 15_000, totalContrib: 20_000 },
        ytd: { employeeContrib: 10_000, totalContrib: 13_000 },
      },
    };
    const totals = {
      retirementWithoutMatch: 15_000,
      retirementWithMatch: 20_000,
      portfolioWithoutMatch: 10_000,
      portfolioWithMatch: 10_000,
      compensation: 100_000,
    };
    const given = {
      inputs: {
        checkpointSource: DEFAULT_CHECKPOINT_SOURCE,
        savingsTargetSource: DEFAULT_SAVINGS_TARGET_SOURCE,
        asOf: PRICES.planStart,
        years: [makeYear({ cash: 12_000 })],
        fiTarget: 1_000_000,
        customGoals: [],
        checklist: {},
      },
      contributions: {
        people: [
          {
            person: { id: 1, name: "Pat" },
            result: {},
            totalCompensation: 100_000,
            salary: 100_000,
            accountTypes: [account],
            totals: {
              views: { projected: totals, blended: totals, ytd: totals },
            },
          },
        ],
        jointAccountTypes: [],
        afterTaxPlans: [],
        spouses: [],
      },
      efund: efundOf(20_000, 4_000, 4),
      mortgage: {
        loans: [
          {
            id: 1,
            principalAndInterest: "1800.00",
            pmi: "0",
            insuranceAndTaxes: "450.00",
          },
        ],
        activeLoanId: 1,
        activeLoanResult: {
          remainingMonths: 200,
          payoffDate: "2043-05-01T00:00:00.000Z",
        },
      },
      projection: null,
      holdings: null,
    };
    // Nothing changed this year, so the full year is this year's summary.
    type Raw = Parameters<typeof buildMilestoneInput>[0];
    const saving = (summary: Raw["contributions"] & Raw["fullYear"]) => ({
      contributions: summary,
      fullYear: summary,
    });
    const base = { ...given, ...saving(given.contributions) };
    // This year's pay is the full year's $100,000, also once the year is closed early.
    const recorded = { grossIncome: 40_000, isCurrent: false };
    const asOf = PRICES.planStart;
    const paid = (contributions: typeof base.fullYear) =>
      atFullYearPay(
        {
          asOf,
          years: [
            makeYear({ ...recorded, year: asOf.year - 1 }),
            makeYear({ ...recorded, year: asOf.year }),
          ],
        },
        contributions,
      ).map((y) => y.grossIncome);
    expect(paid(base.fullYear)).toEqual([40_000, 100_000]);
    expect(paid({ ...given.contributions, people: [] })).toEqual([
      40_000,
      null,
    ]);
    // A date-only payoff string keeps its year in every time zone.
    expect(
      buildMilestoneInput({
        ...base,
        highIncomeThreshold: 200_000,
        mortgage: {
          ...base.mortgage!,
          activeLoanResult: { remainingMonths: 200, payoffDate: "2043-01-01" },
        },
      }).mortgage?.payoffYear,
    ).toBe(2043);
    // A schedule date is noon UTC on its day: east of UTC+12 that is already Jan 1.
    const savedTz = process.env.TZ;
    process.env.TZ = "Pacific/Auckland";
    try {
      const payoffDate = new Date("2043-12-31T12:00:00Z");
      expect(
        buildMilestoneInput({
          ...base,
          highIncomeThreshold: 200_000,
          mortgage: {
            ...base.mortgage!,
            activeLoanResult: { remainingMonths: 200, payoffDate },
          },
        }).mortgage?.payoffYear,
      ).toBe(2043);
    } finally {
      process.env.TZ = savedTz;
    }
    // A reached Paid Off Date reads as ended: the loan is not active, so the
    // home reads paid off in the year its balance ends, not on schedule.
    const paidOff = buildMilestoneInput({
      ...base,
      highIncomeThreshold: 200_000,
      mortgage: {
        ...base.mortgage!,
        activeLoanResult: {
          remainingMonths: 200,
          payoffDate: "2043-05-01",
          paidOffDate: "2026-03-01",
          currentBalance: 0,
        },
      },
    }).mortgage;
    expect(paidOff).toMatchObject({
      active: false,
      payoffYear: null,
      balance: null,
    });
    const paidInput = makeInput({ mortgage: paidOff });
    paidInput.years[2] = { ...paidInput.years[2]!, mortgageBalance: 0 };
    expect(byId(evaluateMilestones(paidInput), "paidOffHome")).toMatchObject({
      status: "reached",
      reachedYear: 2026,
    });
    const below = buildMilestoneInput({
      ...base,
      highIncomeThreshold: 200_000,
    });
    // The 25% rule counts Portfolio money; step 6 the Retirement category.
    expect(below.savings).toMatchObject({
      rate: 0.3,
      retirementRate: 0.2,
      saved: 30_000,
      savedWithMatch: 30_000,
      compensation: 100_000,
      matchCounted: true,
      highIncome: false,
      highIncomeThreshold: 200_000,
    });
    expect(below.match).toEqual({
      captured: 5_000,
      available: 7_500,
      shortfalls: [
        {
          owner: "Pat",
          label: "401k",
          missed: 2_500,
          currentPct: null,
          fullPct: null,
        },
      ],
    });
    expect(below.mortgage).toEqual({
      active: true,
      monthlyHousingCost: 2_250,
      payoffYear: 2043,
      balance: null,
      annualRate: null,
      principalAndInterest: 1_800,
    });
    const above = buildMilestoneInput({ ...base, highIncomeThreshold: 90_000 });
    expect(above.savings).toMatchObject({
      rate: 0.25,
      retirementRate: 0.15,
      // The employers' $5,000 is known whether or not the rate counts it.
      savedWithMatch: 30_000,
      employerMatch: 5_000,
      matchCounted: false,
      highIncome: true,
    });
    expect(above).toMatchObject({
      efundMonths: 5,
      efundEssentialMonthly: 4_000,
    });
    // The rate counts everyone with a current job, as the savings rate reading does: a
    // second earner who saves nothing halves it. Without a job (no `result`), no one counts.
    const none = {
      retirementWithoutMatch: 0,
      retirementWithMatch: 0,
      portfolioWithoutMatch: 0,
      portfolioWithMatch: 0,
      compensation: 100_000,
    };
    const earner = (name: string, result: object | null) => ({
      person: { id: name === "Sam" ? 1 : 2, name },
      result,
      totalCompensation: result ? 100_000 : 0,
      salary: result ? 100_000 : 0,
      accountTypes: [],
      totals: { views: { projected: none, blended: none, ytd: none } },
    });
    const twoEarners = buildMilestoneInput({
      ...base,
      highIncomeThreshold: 300_000,
      ...saving({
        ...given.contributions,
        people: [
          ...given.contributions.people,
          earner("Sam", {}),
          earner("Lee", null),
        ],
      }),
    });
    expect(twoEarners.savings).toMatchObject({
      rate: 0.15,
      saved: 30_000,
      compensation: 200_000,
    });
    // One earner with no contribution rows saves 0%, as the reading says, not unknown; the
    // match and limits still need someone's own account rows.
    const alone = buildMilestoneInput({
      ...base,
      highIncomeThreshold: 300_000,
      ...saving({ ...given.contributions, people: [earner("Sam", {})] }),
    });
    expect(alone.savings).toMatchObject({
      rate: 0,
      saved: 0,
      compensation: 100_000,
    });
    expect(alone.match).toBeNull();
    // Saving only in a joint account counts toward the rate; the match still needs own rows.
    const jointOnly = buildMilestoneInput({
      ...base,
      highIncomeThreshold: 300_000,
      ...saving({
        people: [earner("Sam", {})],
        jointAccountTypes: [account],
        afterTaxPlans: [],
        spouses: [],
      }),
    });
    expect(jointOnly.savings?.saved).toBeGreaterThan(0);
    expect(jointOnly.match).toBeNull();
    // No current job and no rows: still no savings figure.
    const noJob = buildMilestoneInput({
      ...base,
      highIncomeThreshold: 300_000,
      ...saving({ ...given.contributions, people: [earner("Lee", null)] }),
    });
    expect(noJob.savings).toBeNull();
    // A goal with $0 essentials asks for them, whatever its target months.
    const headline = (
      efund: Parameters<typeof buildMilestoneInput>[0]["efund"],
    ) =>
      byId(
        evaluateMilestones(
          buildMilestoneInput({ ...base, efund, highIncomeThreshold: 200_000 }),
        ),
        "emergencyFund",
      ).headline;
    const prompt = "Set your essential expenses to measure the emergency fund";
    expect(headline(efundOf(1_000, 0, 4))).toBe(prompt);
    expect(headline(efundOf(1_000, 0, 0))).toBe(prompt);
    expect(headline(null)).toBe("Set up an emergency fund goal");
    // The essentials a month are known with 0 target months too.
    expect(
      buildMilestoneInput({
        ...base,
        efund: efundOf(1_000, 4_000, 0),
        highIncomeThreshold: 200_000,
      }).efundEssentialMonthly,
    ).toBe(4_000);
  });
});

function efundOf(balance: number, essentials: number, targetMonths: number) {
  return calculateEFund({
    emergencyFundBalance: balance,
    outstandingSelfLoans: 0,
    essentialMonthlyExpenses: essentials,
    targetMonths,
    asOfDate: new Date("2026-06-01T00:00:00Z"),
  });
}
