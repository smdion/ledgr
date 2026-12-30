import { describe, it, expect } from "vitest";
import { classesUnderTarget } from "@/lib/pure/advice/milestones/investing";
import {
  milestoneHoldings,
  milestoneLimits,
  matchShortfalls,
} from "@/lib/pure/advice/milestones/input";
import { makeSavings } from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("recommendations use what Ledgr knows", () => {
  const underSaving = makeSavings({
    rate: 0.22,
    saved: 33_000,
    compensation: 150_000,
  });
  const shortfall = {
    owner: "Pat",
    label: "401k",
    missed: 1_500,
    currentPct: 4,
    fullPct: 6,
  };

  it("the match: which account, the rate that gets it, and what it's worth", () => {
    const r = byId(
      run({
        match: { captured: 3_000, available: 4_500, shortfalls: [shortfall] },
      }),
      "foo2",
    );
    expect(r.nextStep).toBe(
      "Get the full employer match ($1,500.00 a year): raise Pat 401k to 6% of pay (now 4%)",
    );
  });

  it("IRS room: through payroll, per paycheck left; outside it, by the filing deadline", () => {
    const r = byId(
      run({
        limits: [
          {
            fooStep5: false,
            retirement: true,
            owner: "Pat",
            label: "401k",
            contributed: 15_000,
            limit: 23_500,
            payroll: true,
            checksLeft: 4,
          },
          {
            fooStep5: true,
            retirement: true,
            owner: "Pat",
            label: "IRA",
            contributed: 5_000,
            limit: 7_000,
            payroll: false,
          },
        ],
      }),
      "foo5",
    );
    expect(r.nextStep).toBe(
      "Pat IRA: $2,000.00 more reaches the 2026 IRS limit — 2026 contributions are allowed until the tax-filing deadline",
    );
    const r6 = byId(
      run({
        limits: [
          {
            fooStep5: false,
            retirement: true,
            owner: "Pat",
            label: "401k",
            contributed: 15_000,
            limit: 23_500,
            payroll: true,
            checksLeft: 4,
          },
        ],
        savings: makeSavings({ retirementRate: 0.1 }),
      }),
      "foo6",
    );
    expect(r6.nextStep).toBe(
      "Pat 401k: $8,500.00 more reaches the 2026 IRS limit — about $2,125.00 more a paycheck for the 4 left this year",
    );
  });

  it("IRS room never asks a paycheck for more than it has left", () => {
    const limit = (checkRoom: number) => ({
      fooStep5: false,
      retirement: true,
      owner: "Pat",
      label: "401k",
      contributed: 500,
      limit: 23_500,
      payroll: true,
      checksLeft: 1,
      checkRoom,
    });
    const step = (checkRoom: number) =>
      byId(
        run({
          limits: [limit(checkRoom)],
          savings: makeSavings({ retirementRate: 0.1 }),
        }),
        "foo6",
      ).nextStep;
    expect(step(3_500)).toBe(
      "Pat 401k: $23,000.00 more reaches the 2026 IRS limit — about $23,000.00 more a paycheck for the 1 left, but only $3,500.00 of each fits after today's payroll contributions; raise it for next year",
    );
    expect(step(25_000)).toBe(
      "Pat 401k: $23,000.00 more reaches the 2026 IRS limit — about $23,000.00 more a paycheck for the 1 left this year",
    );
  });

  it("the savings rate starts with a missed match", () => {
    const r = byId(
      run({
        savings: underSaving,
        match: { captured: 3_000, available: 4_500, shortfalls: [shortfall] },
      }),
      "savingsRate",
    );
    expect(r.nextStep).toMatch(/— start with the employer match in Pat 401k$/);
  });

  it("the emergency fund in dollars", () => {
    const r = byId(
      run({ efundMonths: 2, efundEssentialMonthly: 4_000 }),
      "emergencyFund",
    );
    expect(r.nextStep).toBe(
      "Add about $4,000.00 to your emergency fund to reach 3 months of essential expenses ($4,000.00 a month)",
    );
  });

  const holdings = (
    sheltered: number | undefined,
    taxable: number | undefined,
  ) => ({
    coverage: 1,
    knownValue: 100_000,
    unlinkedValue: 0,
    unlinkedAccountsValue: 0,
    classes: [
      {
        name: "US stocks",
        share: 0.8,
        targetShare: 0.6,
        shelteredValue: sheltered,
        taxableValue: taxable,
      },
      {
        name: "Bonds",
        share: 0.2,
        targetShare: 0.4,
        shelteredValue: 0,
        taxableValue: 0,
      },
    ],
    expenseRatio: 0.0005,
    costCoverage: 1,
    funds: [],
  });

  it("rebalancing: where a sale costs no tax", () => {
    expect(
      byId(run({ holdings: holdings(80_000, 0) }), "rebalance").nextStep,
    ).toMatch(/ — inside tax-advantaged accounts, so no tax$/);
    expect(
      byId(run({ holdings: holdings(0, 80_000) }), "rebalance").nextStep,
    ).toMatch(
      /steer new contributions; selling in taxable accounts realizes gains$/,
    );
    expect(
      byId(run({ holdings: holdings(10_000, 70_000) }), "rebalance").nextStep,
    ).toMatch(/sell the \$10k in tax-advantaged accounts first \(no tax\)/);
    // Where an over-target class sits isn't known: no claim about where to sell.
    expect(
      byId(run({ holdings: holdings(undefined, undefined) }), "rebalance")
        .nextStep,
    ).toBe("Rebalance about $20k: sell US stocks; buy $20k Bonds");
    expect(classesUnderTarget(holdings(0, 0))).toEqual(["Bonds"]);
  });

  it("fund costs: switch in an account you choose funds in; the plan's menu otherwise; names its funds", () => {
    const r = byId(
      run({
        holdings: {
          ...holdings(0, 0),
          funds: [
            {
              name: "AAA",
              bucket: "us_equity",
              expenseRatio: 0.005,
              switchable: true,
            },
            {
              name: "BBB",
              bucket: "us_equity",
              expenseRatio: 0.005,
              switchable: false,
            },
          ],
        },
      }),
      "fundCosts",
    );
    expect(r.nextStep).toMatch(/Swap AAA \(.*\) for a low-cost index fund/);
    expect(r.nextStep).toMatch(
      /Swap BBB \(.*\) for a cheaper option on the plan's menu/,
    );
    expect(r.subjects).toEqual(["AAA", "BBB"]);
  });
});

describe("input builders: the context recommendations use", () => {
  const acct = (o: Record<string, unknown>) => ({
    categoryKey: "401k",
    accountType: "401k",
    parentCategory: "Retirement",
    limit: 23_500,
    employeeContrib: 10_000,
    limitMoney: { contributions: 10_000, employerMatch: 0 },
    payrollDeductedContrib: 0,
    nonPayrollContrib: 0,
    bonusContrib: 0,
    ...o,
  });

  // The bonus check's 3,000 deferral is paid from the bonus check:
  // each regular check's room is (78,000 − 7,800) ÷ 26 = 2,700.
  it("a bonus check's deferral leaves each regular check's room alone", () => {
    const [row] = milestoneLimits(
      [
        {
          name: "Pat",
          spouse: false,
          checksLeft: 5,
          salary: 78_000,
          periodsPerYear: 26,
          accountTypes: [
            acct({ payrollDeductedContrib: 10_800, bonusContrib: 3_000 }),
          ],
        },
      ],
      [],
    );
    expect(row).toMatchObject({ checkRoom: 2_700 });
  });

  it("limits know how they're filled and the owner's paychecks left", () => {
    const [k, ira] = milestoneLimits(
      [
        {
          name: "Pat",
          spouse: false,
          checksLeft: 5,
          accountTypes: [
            acct({ payrollDeductedContrib: 10_000 }),
            acct({
              categoryKey: "ira",
              accountType: "ira",
              limit: 7_000,
              employeeContrib: 5_000,
              limitMoney: { contributions: 5_000, employerMatch: 0 },
              nonPayrollContrib: 5_000,
            }),
          ],
        },
      ],
      [],
    );
    expect(k).toMatchObject({ payroll: true, checksLeft: 5, checkRoom: null });
    expect(ira).toMatchObject({ payroll: false, checksLeft: 5 });
  });

  it("a person's limits carry each check's room after today's payroll money; a household limit none", () => {
    const pat = (salary: number, payrollDeductedContrib: number) =>
      milestoneLimits(
        [
          {
            name: "Pat",
            spouse: false,
            checksLeft: 5,
            salary,
            periodsPerYear: 26,
            accountTypes: [
              acct({ payrollDeductedContrib }),
              // A Portfolio payroll row takes from the same check.
              acct({
                categoryKey: "brokerage",
                accountType: "brokerage",
                parentCategory: "Portfolio",
                payrollDeductedContrib: 2_600,
              }),
            ],
          },
        ],
        [],
      )[0];
    // (78,000 − 7,800 − 2,600) ÷ 26
    expect(pat(78_000, 7_800)).toMatchObject({
      checksLeft: 5,
      checkRoom: 2_600,
    });
    expect(pat(78_000, 80_000)).toMatchObject({ checkRoom: 0 });
    expect(pat(0, 7_800)).toMatchObject({ checkRoom: null });
    const [joint] = milestoneLimits([], [acct({})]);
    expect(joint).toMatchObject({ checksLeft: null, checkRoom: null });
  });

  it("match shortfalls: accounts a dollar or more short, with the rates", () => {
    expect(
      matchShortfalls([
        {
          name: "Pat",
          accountTypes: [
            {
              ...acct({}),
              employerMatch: 3_000,
              employerMatchAvailable: 4_500,
              currentPctOfSalary: 4,
              fullMatchPctOfSalary: 6,
            } as never,
            {
              ...acct({}),
              employerMatch: 1_000,
              employerMatchAvailable: 1_000.5,
            } as never,
          ],
        },
      ]),
    ).toEqual([
      { owner: "Pat", label: "401k", missed: 1_500, currentPct: 4, fullPct: 6 },
    ]);
  });

  /** A fund whose known part is all US stocks. */
  const fund = (symbol: string, value: number, coverage = 1) => ({
    securityId: null,
    name: symbol,
    symbol,
    value,
    facts: {
      expenseRatio: { value: 0.004 },
      composition: {
        coverage,
        buckets: { us_equity: 1 } as Record<string, number>,
      },
    },
  });
  const holdingsOf = (accounts: object[], total: number, known = total) =>
    milestoneHoldings({
      allocation: {
        total,
        unknown: total - known,
        rows: [
          { name: "US", value: known, targetPct: 1, buckets: ["us_equity"] },
        ],
      },
      cost: { expenseRatio: 0.004, coveredShare: 1 },
      accounts,
    } as never)!;

  it("holdings: a partly known fund counts for its known part of the whole", () => {
    const h = holdingsOf(
      [
        {
          accountType: "brokerage",
          holdings: [fund("SEVEN", 100, 0.07), fund("MOST", 100, 0.65)],
        },
      ],
      200,
      72,
    );
    // The class's dollars by place add up to the class's own value.
    expect(h.classes[0]!.taxableValue).toBeCloseTo(72);
    // A fund 7% known has no main category, so it isn't judged or swapped.
    expect(h.funds.map((f) => f.name)).toEqual(["MOST"]);
  });

  it("holdings: each class's dollars by taxable vs tax-advantaged, and which funds can switch", () => {
    const h = holdingsOf(
      [
        { accountType: "brokerage", holdings: [fund("TAX", 100)] },
        { accountType: "401k", holdings: [fund("PLAN", 200)] },
      ],
      300,
    );
    expect(h.classes[0]).toMatchObject({
      taxableValue: 100,
      shelteredValue: 200,
    });
    expect(
      Object.fromEntries(h.funds.map((f) => [f.name, f.switchable])),
    ).toEqual({
      TAX: true,
      PLAN: false,
    });
  });
});
