/**
 * Answer key: a joint account of a type with an IRS limit. An HSA, an IRA and a 401(k) each have
 * one owner (Pub 969; IRC 408(a); 402(g)), so one joint account holds one owner's limit, never
 * the household's. Every figure is worked by hand from the 2026 limits: IRA 7,500 (IRC
 * 219(b)(5)(A); 1,100 more at 50, 219(b)(5)(B)), family HSA 8,750 (Rev. Proc. 2025-19), HSA
 * catch-up 1,000 at 55, into the owner's own HSA only (223(b)(3), (b)(5)). Invented households.
 */
import { describe, expect, it } from "vitest";
import {
  accountGroupLimits,
  capContributionsByLimitGroup,
} from "@/lib/pure/contributions/contribution-caps";
import type { CapRow } from "@/lib/pure/contributions/contribution-caps.types";
import { limitHolder } from "@/lib/pure/contributions/joint-caps";
import { taxDataLimitMap } from "../../helpers/tax-data";
import { cents } from "../../fixtures/answer-key";

const YEAR = 2026;
const limits = Object.fromEntries(
  [...taxDataLimitMap()].flatMap(([key, value]) => {
    const [year, type] = key.split(":");
    return Number(year) === YEAR ? [[type!, value]] : [];
  }),
);

type Row = Partial<CapRow> & Pick<CapRow, "personId" | "employeeAnnual">;
const ira = (r: Row): Omit<CapRow, "id"> => ({
  accountType: "ira",
  hsaCoverageType: null,
  employerAnnual: 0,
  reducesCompensation: false,
  ...r,
});
const hsa = (r: Row) =>
  ira({ accountType: "hsa", hsaCoverageType: "family", ...r });

/** A couple on a joint return, `ages` at Dec 31, 200,000 of pay each. */
const couple = (ages: readonly [number, number]) => ({
  taxYear: YEAR,
  filingStatus: "MFJ",
  limits,
  people: ages.map((age, k) => ({
    id: k + 1,
    spouseId: 2 - k,
    birthYear: YEAR - age,
    wages: 200_000,
  })),
});

const run = (
  ages: readonly [number, number],
  rows: readonly Omit<CapRow, "id">[],
) => {
  const out = capContributionsByLimitGroup(
    rows.map((r, id) => ({ ...r, id })),
    couple(ages),
  );
  return {
    rows: rows.map((_, id) => {
      const { cappedAnnual, limit, maxEmployee } = out.byRow.get(id)!;
      // A row the pass left with no limit fails its figure.
      return {
        cappedAnnual,
        limit: limit ?? NaN,
        maxEmployee: maxEmployee ?? NaN,
      };
    }),
    groups: out.groupLimits,
  };
};

describe("whose room a row counts against", () => {
  it("a person's, or a joint row's account's; with no known account, its own", () => {
    const of = (personId: number | null, performanceAccountId: number | null) =>
      limitHolder({ id: 3, personId, performanceAccountId });
    expect([of(1, 7), of(null, 7), of(null, null)]).toEqual([
      "person:1",
      "account:7",
      "row:3",
    ]);
  });
});

describe("limits: a joint account holds one owner's limit", () => {
  it("limits/JNT-HSA [LIM-06] a joint family HSA, spouses both 55: 9,750", () => {
    // 8,750 + the owner's 1,000. The other's 1,000 needs an HSA of their own.
    const { rows, groups } = run(
      [55, 55],
      [hsa({ personId: null, employeeAnnual: 20_000 })],
    );
    cents(rows[0]!.cappedAnnual, 9_750);
    cents(rows[0]!.limit, 9_750);
    cents(rows[0]!.maxEmployee, 9_750);
    cents(groups.get("hsa")!, 9_750);
  });

  it("limits/JNT-HSA-AGE [LIM-06] spouses 56 and 40: the older one's 9,750", () => {
    // Nobody says whose it is: the most either could put in.
    const { rows } = run(
      [40, 56],
      [hsa({ personId: null, employeeAnnual: 20_000 })],
    );
    cents(rows[0]!.cappedAnnual, 9_750);
  });

  it("limits/JNT-HSA-BESIDE [LIM-06] beside one spouse's full HSA (both 55): 1,000", () => {
    // The first spouse's own HSA takes the shared 8,750 and their 1,000. The joint
    // one can only be the other's, who has their own 1,000 left.
    const { rows, groups } = run(
      [55, 55],
      [
        hsa({ personId: 1, employeeAnnual: 9_750 }),
        hsa({ personId: null, employeeAnnual: 5_000 }),
      ],
    );
    cents(rows[0]!.cappedAnnual, 9_750);
    cents(rows[1]!.cappedAnnual, 1_000);
    // Two HSAs: 8,750 once and each spouse's 1,000.
    cents(groups.get("hsa")!, 10_750);
  });

  it("limits/JNT-IRA [LIM-06] a joint IRA, spouses 40: 7,500", () => {
    const { rows, groups } = run(
      [40, 40],
      [ira({ personId: null, employeeAnnual: 20_000 })],
    );
    cents(rows[0]!.cappedAnnual, 7_500);
    cents(rows[0]!.limit, 7_500);
    cents(groups.get("ira")!, 7_500);
  });

  it("limits/JNT-IRA-ROOM [LIM-06] beside 3,000 and 5,000 of the spouses' own: 4,500", () => {
    // 7,500 − 3,000 = 4,500 or 7,500 − 5,000 = 2,500, never both.
    const { rows } = run(
      [40, 40],
      [
        ira({ personId: 1, employeeAnnual: 3_000 }),
        ira({ personId: 2, employeeAnnual: 5_000 }),
        ira({ personId: null, employeeAnnual: 9_000 }),
      ],
    );
    cents(rows[2]!.cappedAnnual, 4_500);
  });

  it("limits/JNT-IRA-PARTS [LIM-06] one joint IRA's Traditional and Roth parts share one 7,500", () => {
    const part = { personId: null, account: 7, employeeAnnual: 5_000 };
    const { rows } = run([40, 40], [ira(part), ira(part)]);
    cents(rows[0]!.cappedAnnual, 3_750);
    cents(rows[1]!.cappedAnnual, 3_750);
  });

  it("limits/JNT-IRA-TWO [LIM-06] two joint IRAs can be one of each spouse's: 7,500 each", () => {
    const joint = (account: number, employeeAnnual: number) =>
      ira({ personId: null, account, employeeAnnual });
    const { rows, groups } = run([40, 40], [joint(7, 20_000), joint(8, 7_500)]);
    cents(rows[0]!.cappedAnnual, 7_500);
    cents(rows[1]!.cappedAnnual, 7_500);
    cents(groups.get("ira")!, 15_000);
    // Beside 7,500 of the first spouse's own, both can only be the second's: 7,500 in all.
    const beside = run(
      [40, 40],
      [
        ira({ personId: 1, employeeAnnual: 7_500 }),
        joint(7, 7_500),
        joint(8, 7_500),
      ],
    ).rows;
    cents(beside[1]!.cappedAnnual, 3_750);
    cents(beside[2]!.cappedAnnual, 3_750);
    // Each account's most is what the other leaves of that 7,500.
    cents(beside[1]!.maxEmployee, 3_750);
  });

  it("limits/JNT-IRA-OWNED-PARTS [LIM-06] an IRA whose parts have different owners isn't joint: 7,500 each", () => {
    const { rows } = run(
      [40, 40],
      [
        ira({ personId: 1, account: 7, employeeAnnual: 10_000 }),
        ira({ personId: 2, account: 7, employeeAnnual: 10_000 }),
      ],
    );
    cents(rows[0]!.cappedAnnual, 7_500);
    cents(rows[1]!.cappedAnnual, 7_500);
  });

  it("limits/JNT-GROUP [LIM-06] the same limits from who holds which account", () => {
    const of = (...accounts: (number | null)[]) =>
      accountGroupLimits(
        accounts.map((account) => ({
          personId: null,
          account,
          accountType: "ira",
          hsaCoverageType: null,
        })),
        couple([40, 40]),
      ).get("ira")!;
    cents(of(7, 7), 7_500);
    cents(of(7, 8), 15_000);
  });
});
