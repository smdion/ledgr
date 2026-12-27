import { describe, it, expect } from "vitest";
import { parseMilestoneSettings } from "@/lib/pure/advice/milestones/milestones";
import {
  milestoneHoldings,
  megaBackdoorRoom,
} from "@/lib/pure/advice/milestones/input";
import { makeSavings } from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("r/personalfinance", () => {
  it("the household picks one savings rule; 15% counts Retirement money only", () => {
    const savings = makeSavings({ rate: 0.29, retirementRate: 0.149 });
    const mg = run({ savings }).map((r) => r.id);
    expect(mg).toContain("savingsRate");
    expect(mg).not.toContain("pfRetirementRate");
    const results = run({ savings, savingsTargetSource: "personalFinance" });
    expect(results.map((r) => r.id)).not.toContain("savingsRate");
    const r = byId(results, "pfRetirementRate");
    expect(r.status).toBe("reached"); // 14.9% rounds to 15%
    expect(r.note).toContain("20% is the upper end");
    // FOO step 7 stays Money Guy's.
    expect(byId(results, "foo7").status).toBe("reached");
    expect(
      byId(
        run({
          savings: makeSavings({ retirementRate: 0.12 }),
          savingsTargetSource: "personalFinance",
        }),
        "pfRetirementRate",
      ).status,
    ).toBe("behind");
  });

  it("mega backdoor room: total-additions limit less deferrals (no catch-up) and match", () => {
    const limits = {
      "401k_employee_limit": 24_500,
      "401k_total_additions_limit": 72_000,
    };
    expect(
      megaBackdoorRoom(
        [
          {
            name: "Pat",
            compensation: 150_000,
            accountTypes: [
              {
                categoryKey: "401k",
                employeeContrib: 20_000,
                employerMatch: 5_000,
              },
              { categoryKey: "ira", employeeContrib: 7_500, employerMatch: 0 },
            ],
          },
          {
            // 50+: 32,500 deferred, but catch-up doesn't count toward 415(c).
            name: "Sam",
            compensation: 200_000,
            accountTypes: [
              {
                categoryKey: "401k",
                employeeContrib: 32_500,
                employerMatch: 6_000,
              },
            ],
          },
          {
            name: "Lee",
            compensation: 90_000,
            accountTypes: [
              { categoryKey: "ira", employeeContrib: 7_500, employerMatch: 0 },
            ],
          },
          {
            // Part-time: 415(c) caps at 100% of pay.
            name: "Kim",
            compensation: 30_000,
            accountTypes: [
              {
                categoryKey: "401k",
                employeeContrib: 10_000,
                employerMatch: 1_000,
              },
            ],
          },
        ],
        limits,
      ),
    ).toEqual([
      { owner: "Pat", room: 47_000, limit: 72_000 },
      { owner: "Sam", room: 41_500, limit: 72_000 },
      { owner: "Kim", room: 19_000, limit: 30_000 },
    ]);
    expect(
      megaBackdoorRoom(
        [
          {
            name: "Pat",
            compensation: 100_000,
            accountTypes: [
              { categoryKey: "401k", employeeContrib: 1, employerMatch: 0 },
            ],
          },
        ],
        {},
      ),
    ).toEqual([{ owner: "Pat", room: null, limit: null }]);
    // Pay not known or none, or no base limit row: 415(c)'s room can't be told, so it
    // is unknown, never the full limit.
    const plan = [
      { categoryKey: "401k", employeeContrib: 20_000, employerMatch: 0 },
    ];
    const unknownRoom = [{ owner: "Pat", room: null, limit: null }];
    for (const compensation of [null, 0])
      expect(
        megaBackdoorRoom(
          [{ name: "Pat", compensation, accountTypes: plan }],
          limits,
        ),
      ).toEqual(unknownRoom);
    expect(
      megaBackdoorRoom(
        [{ name: "Pat", compensation: 150_000, accountTypes: plan }],
        { "401k_total_additions_limit": 72_000 },
      ),
    ).toEqual(unknownRoom);
    const r = byId(
      run({ megaBackdoor: [{ owner: "Pat", room: 47_000, limit: 72_000 }] }),
      "megaBackdoor",
    );
    expect(r.status).toBe("unknown");
    expect(r.headline).toBe("Up to $47,000.00 a year of after-tax room");
    // A person whose room isn't known is named, and left out of the total.
    const both = byId(
      run({
        megaBackdoor: [
          { owner: "Pat", room: 47_000, limit: 72_000 },
          { owner: "Sam", room: null, limit: null },
        ],
      }),
      "megaBackdoor",
    );
    expect(both.headline).toBe("Up to $47,000.00 a year of after-tax room");
    expect(both.nextStep).toBe(
      "Pat: $47,000.00 of the $72,000.00 limit left · Sam: pay or IRS limit not known",
    );
    expect(
      byId(run({ megaBackdoor: unknownRoom }), "megaBackdoor"),
    ).toMatchObject({ headline: "Pay or IRS limit not known", value: null });
    expect(byId(run({ megaBackdoor: [] }), "megaBackdoor").headline).toBe(
      "No workplace plan set up",
    );
  });

  it("near-term brokerage goals belong out of stocks", () => {
    const at = (goals: { name: string; targetYear: number }[]) =>
      byId(run({ brokerageGoals: goals }), "goalHorizon");
    expect(at([]).status).toBe("unknown");
    expect(at([{ name: "Car", targetYear: 2028 }])).toMatchObject({
      status: "behind",
      nextStep:
        "Move money for Car (2028) out of stocks into savings, CDs or I bonds — due within 3 years",
    });
    expect(at([{ name: "Roof", targetYear: 2030 }]).status).toBe("onTrack");
    expect(at([{ name: "Cabin", targetYear: 2040 }]).status).toBe("reached");
  });

  it("a goal past its year isn't judged: it asks to be updated or closed", () => {
    const at = (goals: { name: string; targetYear: number }[]) =>
      byId(run({ brokerageGoals: goals }), "goalHorizon");
    expect(at([{ name: "Boat", targetYear: 2020 }])).toMatchObject({
      status: "unknown",
      headline: "1 brokerage goal past its year",
      note: "Boat (2020) is past its year: update or close it",
      nextStep: null,
    });
    expect(
      at([
        { name: "Boat", targetYear: 2020 },
        { name: "Cabin", targetYear: 2040 },
      ]),
    ).toMatchObject({
      status: "onTrack",
      note: "Boat (2020) is past its year: update or close it",
    });
    expect(
      at([
        { name: "Boat", targetYear: 2020 },
        { name: "Car", targetYear: 2028 },
      ]),
    ).toMatchObject({
      status: "behind",
      nextStep:
        "Move money for Car (2028) out of stocks into savings, CDs or I bonds — due within 3 years",
      note: "Boat (2020) is past its year: update or close it",
    });
  });

  it("judges each fund against its category's bar", () => {
    const holdings = milestoneHoldings({
      allocation: { total: 100, unknown: 0, rows: [] },
      cost: { expenseRatio: 0.001, coveredShare: 1 },
      accounts: [
        {
          holdings: [
            {
              securityId: 1,
              name: "Total US",
              symbol: "AAA",
              facts: {
                expenseRatio: { value: 0.0003 },
                composition: {
                  coverage: 1,
                  buckets: {
                    us_equity: 0.99,
                    intl_equity: 0,
                    us_bond: 0,
                    intl_bond: 0,
                    tips: 0,
                    cash: 0.01,
                    other: 0,
                  },
                },
              },
            },
            {
              securityId: 2,
              name: "Pricey US",
              symbol: "BBB",
              facts: {
                expenseRatio: { value: 0.0044 },
                composition: {
                  coverage: 1,
                  buckets: {
                    us_equity: 0.95,
                    intl_equity: 0,
                    us_bond: 0,
                    intl_bond: 0,
                    tips: 0,
                    cash: 0.05,
                    other: 0,
                  },
                },
              },
            },
            {
              // A balanced fund has no main category: not judged.
              securityId: 3,
              name: "Balanced",
              symbol: "CCC",
              facts: {
                expenseRatio: { value: 0.005 },
                composition: {
                  coverage: 1,
                  buckets: {
                    us_equity: 0.5,
                    intl_equity: 0,
                    us_bond: 0.5,
                    intl_bond: 0,
                    tips: 0,
                    cash: 0,
                    other: 0,
                  },
                },
              },
            },
          ],
        },
        // The same fund in a second account counts once.
        {
          holdings: [
            {
              securityId: 1,
              name: "Total US",
              symbol: "AAA",
              facts: {
                expenseRatio: { value: 0.0003 },
                composition: {
                  coverage: 1,
                  buckets: {
                    us_equity: 1,
                    intl_equity: 0,
                    us_bond: 0,
                    intl_bond: 0,
                    tips: 0,
                    cash: 0,
                    other: 0,
                  },
                },
              },
            },
          ],
        },
      ],
    });
    expect(holdings?.funds).toHaveLength(2);
    const r = byId(run({ holdings }), "fundCosts");
    expect(r).toMatchObject({
      status: "behind",
      headline: "1 of 2 funds above the low-cost bar for their asset class",
      nextStep:
        "Swap BBB (0.44% a year) for a cheaper option on the plan's menu — under 0.10% is low-cost for US stocks",
    });
  });

  it("parses the savings rule setting", () => {
    expect(
      parseMilestoneSettings({
        customGoals: [],
        checklist: {},
        savingsTargetSource: "personalFinance",
      }).savingsTargetSource,
    ).toBe("personalFinance");
    expect(
      parseMilestoneSettings({
        customGoals: [],
        checklist: {},
        savingsTargetSource: "nope",
      }).savingsTargetSource,
    ).toBe("moneyGuy");
  });
});
