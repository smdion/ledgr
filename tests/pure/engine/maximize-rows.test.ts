/** Auto Maximize rows: each takes its share of its person's room in its limit group. */
import { describe, expect, it } from "vitest";
import {
  maximizedMoney,
  withStoredAmounts,
} from "@/lib/pure/engine/maximize-rows";
import { fundGapYearSaving } from "@/lib/pure/engine/projection-year-handlers/gap-year-saving";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import type { AccumulationSlot } from "@/lib/pure/engine/types/routing";
import { buildCategoryRecord } from "@/lib/config/account-types";
import { acct } from "../fixtures/two-person-household";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";

const ira = withAccountId(acct("Alex IRA", "ira", 0, 1));

/** Alex's IRA row of `dollars`, with Auto Maximize on at `part` unless `over` says. */
const row = (
  id: number,
  dollars: number,
  over: Partial<ContributionSpec> = {},
): ContributionSpec => ({
  category: "ira",
  name: "Alex IRA",
  method: "fixed_annual",
  value: dollars,
  salaryFraction: 0,
  baseAnnual: dollars,
  taxTreatment: "pre_tax",
  personId: 1,
  allocationPriority: 0,
  contributionAccountId: id,
  account: paysInto(ira),
  maximize: { weight: dollars, part: 1 },
  ...over,
});

/** 2027: a 7,000 IRA limit; Alex is 37, so no catch-up. */
const YEAR = {
  ctx: {
    taxYear: 2027,
    filingStatus: "MFJ",
    limits: { ira_limit: 7_000, ira_catchup_limit: 1_000 },
  },
  people: [{ id: 1, birthYear: 1990 }],
  employerMatch: buildCategoryRecord(() => 0),
  wagesByPerson: null,
};

describe("maximizedMoney", () => {
  it("leaves the money as it is with no maximize row", () => {
    const money = [3_000];
    expect(
      maximizedMoney([row(1, 3_000, { maximize: undefined })], money, YEAR),
    ).toBe(money);
  });

  it("gives a maximize row the room: 7,000", () => {
    const [money] = maximizedMoney([row(1, 3_000)], [3_000], YEAR);
    expect(money).toBeCloseTo(7_000, 2);
  });

  it("splits the room by weight: 3,000 and 1,000 take 5,250 and 1,750", () => {
    const money = maximizedMoney(
      [row(1, 3_000), row(2, 1_000)],
      [3_000, 1_000],
      YEAR,
    );
    expect(money[0]).toBeCloseTo(5_250, 2);
    expect(money[1]).toBeCloseTo(1_750, 2);
  });

  it("splits the room equally when no row had money: 3,500 each", () => {
    const money = maximizedMoney([row(1, 0), row(2, 0)], [0, 0], YEAR);
    expect(money[0]).toBeCloseTo(3_500, 2);
    expect(money[1]).toBeCloseTo(3_500, 2);
  });

  // The 401(k) limit is yearly and one for all a person's jobs (owner Q-SWITCH-RULES-V012 (3),
  // re-decided 12-21). Job A put in 5,000 and ended June 30; job B, on Auto Maximize from July 1,
  // takes all the 19,500 A leaves in the 24,500 limit, not half of it.
  describe("part-year jobs share one yearly 401(k) limit of 24,500", () => {
    const k401 = { category: "401k" as const, name: "Alex 401(k)" };
    const year = {
      ...YEAR,
      ctx: { ...YEAR.ctx, limits: { "401k_employee_limit": 24_500 } },
    };
    const jobA = row(1, 5_000, { ...k401, maximize: undefined });

    it("a job from July 1 after one that put in 5,000 takes the 19,500 left", () => {
      const jobB = row(2, 0, { ...k401 });
      const [a, b] = maximizedMoney([jobA, jobB], [5_000, 0], year);
      expect(a).toBe(5_000);
      expect(b).toBeCloseTo(19_500, 2);
    });

    it("a job from October 1 alone can reach the whole 24,500", () => {
      const [late] = maximizedMoney([row(2, 0, { ...k401 })], [0], year);
      expect(late).toBeCloseTo(24_500, 2);
    });

    it("two part-year maximize jobs beside a third never pass the limit: 19,500 in all", () => {
      const rows = [jobA, row(2, 3_000, k401), row(3, 1_000, k401)];
      const [, b, c] = maximizedMoney(rows, [5_000, 3_000, 1_000], year);
      expect(b! + c!).toBeCloseTo(19_500, 2);
      expect(b).toBeCloseTo(14_625, 2);
    });
  });

  it("takes its part of the room: half of 7,000 is 3,500", () => {
    const half = row(1, 3_000, { maximize: { weight: 3_000, part: 0.5 } });
    expect(maximizedMoney([half], [3_000], YEAR)[0]).toBeCloseTo(3_500, 2);
  });

  it("keeps a row's money when its type has no IRS limit", () => {
    const brokerage = row(1, 3_000, { category: "brokerage" });
    expect(maximizedMoney([brokerage], [3_000], YEAR)[0]).toBe(3_000);
  });

  // A family HSA limit is one room for both spouses plus each one's own catch-up:
  // 8,550 + 1,000 + 1,000 = 10,550, split equally: 5,275 each.
  it("gives a family HSA both spouses' catch-ups: 5,275 each of 10,550", () => {
    const hsa = (personId: number) =>
      row(personId, 1_000, {
        category: "hsa",
        taxTreatment: "hsa",
        hsaCoverageType: "family",
        personId,
      });
    const money = maximizedMoney([hsa(1), hsa(2)], [1_000, 1_000], {
      ...YEAR,
      ctx: {
        ...YEAR.ctx,
        limits: {
          hsa_individual_limit: 4_300,
          hsa_family_limit: 8_550,
          hsa_catchup_limit: 1_000,
        },
      },
      people: [
        { id: 1, birthYear: 1960 },
        { id: 2, birthYear: 1960 },
      ],
    });
    expect(money[0]).toBeCloseTo(5_275, 2);
    expect(money[1]).toBeCloseTo(5_275, 2);
  });

  // Only the joint return's spouses share the family room (IRC 223(b)(5)): they split 8,550,
  // 4,275 each. A parent of 57 on self-only coverage keeps their own 4,300 + 1,000 catch-up.
  it("leaves a parent out of the spouses' family room: 4,275, 4,275 and 5,300", () => {
    const hsa = (personId: number, coverage: string) =>
      row(personId, 1_000, {
        category: "hsa",
        taxTreatment: "hsa",
        hsaCoverageType: coverage,
        personId,
      });
    const money = maximizedMoney(
      [hsa(1, "family"), hsa(2, "family"), hsa(3, "self_only")],
      [1_000, 1_000, 1_000],
      {
        ...YEAR,
        ctx: {
          ...YEAR.ctx,
          limits: {
            hsa_individual_limit: 4_300,
            hsa_family_limit: 8_550,
            hsa_catchup_limit: 1_000,
          },
        },
        people: [
          { id: 1, spouseId: 2, birthYear: 1990 },
          { id: 2, spouseId: 1, birthYear: 1990 },
          { id: 3, spouseId: null, birthYear: 1970 },
        ],
      },
    );
    expect(money[0]).toBeCloseTo(4_275, 2);
    expect(money[1]).toBeCloseTo(4_275, 2);
    expect(money[2]).toBeCloseTo(5_300, 2);
  });

  // One spouse 55+, one under 55: 8,550 + 1,000 = 9,550. By weight (500 : 8,000) the
  // younger one would take 8,986, past their own 8,550; the 1,000 left goes to the other.
  it("hands what a row can't take to its peers: 1,000 and 8,550 of 9,550", () => {
    const hsa = (personId: number, dollars: number) =>
      row(personId, dollars, {
        category: "hsa",
        taxTreatment: "hsa",
        hsaCoverageType: "family",
        personId,
      });
    const money = maximizedMoney([hsa(1, 500), hsa(2, 8_000)], [500, 8_000], {
      ...YEAR,
      ctx: {
        ...YEAR.ctx,
        limits: {
          hsa_individual_limit: 4_300,
          hsa_family_limit: 8_550,
          hsa_catchup_limit: 1_000,
        },
      },
      people: [
        { id: 1, birthYear: 1960 },
        { id: 2, birthYear: 1980 },
      ],
    });
    expect(money[0]).toBeCloseTo(1_000, 2);
    expect(money[1]).toBeCloseTo(8_550, 2);
  });

  // Pay 30,000; Alex is 52. The pre-tax 401(k) takes its 20,000 + 5,000 catch-up
  // room, which leaves 30,000 − 25,000 = 5,000 of pay for the IRA (IRC 219(b)(1)(B)).
  it("sizes an IRA beside a maximized pre-tax 401(k) on the pay left: 25,000 and 5,000", () => {
    const k401 = row(2, 1_000, { category: "401k" });
    const money = maximizedMoney([k401, row(1, 1_000)], [1_000, 1_000], {
      ...YEAR,
      ctx: {
        ...YEAR.ctx,
        limits: {
          ...YEAR.ctx.limits,
          "401k_employee_limit": 20_000,
          "401k_catchup_limit": 5_000,
        },
      },
      people: [{ id: 1, birthYear: 1975 }],
      wagesByPerson: new Map([[1, 30_000]]),
    });
    expect(money[0]).toBeCloseTo(25_000, 2);
    expect(money[1]).toBeCloseTo(5_000, 2);
  });

  // A joint row's room is what one owner has left after their own rows: the
  // household's one person takes the 7,000, so the joint row has none.
  it("counts one room once for an owned and a joint maximize row: 7,000 and 0", () => {
    const money = maximizedMoney(
      [row(1, 1_000), row(2, 1_000, { personId: null })],
      [1_000, 1_000],
      YEAR,
    );
    expect(money[0]).toBeCloseTo(7_000, 2);
    expect(money[1]).toBeCloseTo(0, 2);
  });
});

describe("a joint maximize row beside another joint account", () => {
  it("takes its own account's 7,000, not what the other account leaves of it", () => {
    // Two people, 7,000 each: two joint IRAs can be one of each one's. The set one holds 7,000.
    const other = withAccountId(acct("Shared IRA", "ira", 0, 1));
    const joint = { personId: null };
    const set = { maximize: undefined, account: { kind: "unlinked" } } as const;
    const money = maximizedMoney(
      [
        row(1, 1_000, { ...joint, account: paysInto(other) }),
        row(2, 7_000, { ...joint, ...set }),
      ],
      [1_000, 7_000],
      {
        ...YEAR,
        people: [
          { id: 1, birthYear: 1990 },
          { id: 2, birthYear: 1990 },
        ],
      },
    );
    expect(money[0]).toBeCloseTo(7_000, 2);
    expect(money[1]).toBeCloseTo(7_000, 2);
  });
});

describe("withStoredAmounts", () => {
  it("turns Auto Maximize off and keeps the rest of the row", () => {
    const [stored] = withStoredAmounts([row(1, 3_000)]);
    expect(stored!.maximize).toBeUndefined();
    expect(stored!.baseAnnual).toBe(3_000);
  });
});

describe("a short year's saving cut", () => {
  it("scales a maximize row's part and keeps its weight", () => {
    const portfolio = row(1, 4_000, { parentCategory: "Portfolio" });
    // A slot with only the field the cut reads: $1,000 at a whole part.
    const sized = (specs: readonly ContributionSpec[] | undefined) => ({
      slots: [
        {
          employeeContrib: 1_000 * specs![0]!.maximize!.part,
        } as AccumulationSlot,
      ],
    });
    // Pay is $500 short with all of it saved.
    const funded = fundGapYearSaving(
      [portfolio],
      0,
      sized([portfolio]),
      sized,
      (s) => Math.max(0, s.slots[0]!.employeeContrib - 500),
    );
    expect(funded.specs?.[0]?.maximize).toEqual({ weight: 4_000, part: 0.5 });
    expect(funded.skipped).toBe(500);
  });
});
