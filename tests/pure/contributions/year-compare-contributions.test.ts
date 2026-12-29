/** Compare Years' Contributions card: whose money went in, and the room left under a year's own
 *  IRS limits. Limits and amounts are made up, so each expected figure is worked by hand. */
import { describe, expect, it } from "vitest";
import {
  comparableLimits,
  contributionRows,
  limitRows,
  limitYear,
} from "@/lib/pure/contributions/year-compare-contributions";

const LIMITS = {
  "401k_employee_limit": 20_000,
  "401k_catchup_limit": 7_000,
  "401k_super_catchup_limit": 10_000,
  ira_limit: 7_000,
  ira_catchup_limit: 1_000,
};
const [PLANS, IRAS] = comparableLimits();
const ALEX = { id: 1, dateOfBirth: "1985-03-01" };

const row = (
  accountType: string,
  totalContributions: number,
  employerContributions = 0,
  ownerPersonId: number | null = ALEX.id,
) => ({
  accountType,
  totalContributions,
  employerContributions,
  ownerPersonId,
});
type Row = ReturnType<typeof row>;

const inYear = (
  accounts: Row[],
  over: Partial<Parameters<typeof limitYear>[2]> = {},
) => ({ year: 2025, accounts, categories: [], limits: LIMITS, ...over });

describe("contributionRows", () => {
  it("splits the total into your money and the employer's", () => {
    const rows = contributionRows({
      earlier: { totalContributions: 12_000, employerContributions: 2_000 },
      later: { totalContributions: 15_500, employerContributions: 3_000 },
    });
    expect(rows).toMatchObject([
      { name: "ownMoney", earlier: 10_000, later: 12_500, change: 2_500 },
      { name: "employerMoney", earlier: 2_000, later: 3_000, change: 1_000 },
    ]);
  });

  it("has no employer row with none in either year, and no figure for a missing year", () => {
    const rows = contributionRows({
      earlier: null,
      later: { totalContributions: 500, employerContributions: 0 },
    });
    expect(rows).toMatchObject([
      { name: "ownMoney", earlier: null, later: 500, change: null },
    ]);
  });
});

describe("limitYear", () => {
  it("holds a person's 401(k) and 403(b) money to one limit, the employer's left out", () => {
    expect(PLANS!.types).toEqual(["401k", "403b"]);
    const accounts = [
      row("401k", 15_000, 4_000),
      row("403b", 3_000),
      row("ira", 6_000),
      row("401k", 9_000, 0, 2),
    ];
    // 20,000 - (11,000 + 3,000).
    expect(limitYear(ALEX, PLANS!, inYear(accounts))).toEqual({
      limit: 20_000,
      room: 6_000,
      issue: null,
    });
    expect(limitYear(ALEX, IRAS!, inYear(accounts))).toMatchObject({
      limit: 7_000,
      room: 1_000,
    });
  });

  it.each([
    [1976, 20_000],
    [1975, 27_000],
    [1965, 30_000],
    [1962, 30_000],
    [1961, 27_000],
  ])(
    "sizes the limit for someone born in %i at that year's age",
    (born, limit) => {
      const person = { id: 1, dateOfBirth: `${born}-12-31` };
      const read = limitYear(person, PLANS!, inYear([row("401k", 0)]));
      expect(read!.limit).toBe(limit);
    },
  );

  it("has no limit or room in a year whose limits aren't stored", () => {
    const year = inYear([row("401k", 5_000)], { limits: null });
    expect(limitYear(ALEX, PLANS!, year)).toEqual({
      limit: null,
      room: null,
      issue: null,
    });
  });

  it("is nothing for a person with no account of the kind", () => {
    expect(limitYear(ALEX, IRAS!, inYear([row("401k", 5_000)]))).toBeNull();
  });

  it("never leaves room below zero, and says more went in than the limit", () => {
    const read = limitYear(ALEX, PLANS!, inYear([row("401k", 25_000)]));
    expect(read).toEqual({ limit: 20_000, room: 0, issue: "over" });
  });

  it.each([
    ["noOwner", [row("401k", 5_000), row("403b", 100, 0, null)], []],
    ["noOwner", [row("401k", 5_000, 0, null)], []],
    ["employerOverTotal", [row("401k", 1_000, 1_500)], []],
    [
      "apart",
      [row("401k", 5_000)],
      [
        {
          category: "401k/IRA",
          totalContributions: 6_000,
          employerContributions: 0,
        },
      ],
    ],
  ])("doesn't know the room: %s", (issue, accounts, categories) => {
    const year = inYear(accounts, { categories });
    expect(limitYear(ALEX, PLANS!, year)).toEqual({
      limit: 20_000,
      room: null,
      issue,
    });
  });

  it("leaves out the HSA, whose coverage no year stores", () => {
    expect(comparableLimits().flatMap((g) => g.types)).not.toContain("hsa");
  });
});

describe("limitRows", () => {
  it("shows a dash for the room in a year still open", () => {
    const year = { limit: 20_000, room: 5_000, issue: null };
    const [limit, room] = limitRows(
      { earlier: year, later: { ...year, limit: 21_000 } },
      { earlier: false, later: true },
      { earlier: false, later: false },
    );
    expect(limit).toMatchObject({ earlier: 20_000, later: 21_000 });
    expect(room).toMatchObject({
      earlier: 5_000,
      later: null,
      change: null,
      noFigure: { earlier: false, later: true },
    });
  });

  it("shows a dash for both in a year the person had no such account", () => {
    const rows = limitRows(
      { earlier: null, later: { limit: 20_000, room: 5_000, issue: null } },
      { earlier: false, later: false },
      { earlier: true, later: false },
    );
    const noFigure = { earlier: true, later: false };
    expect(rows).toMatchObject([
      { earlier: null, later: 20_000, change: null, noFigure },
      { earlier: null, later: 5_000, change: null, noFigure },
    ]);
  });
});
