/** What a year is closed with (closing-figures.ts), on invented people and snapshots. */
import { describe, expect, it } from "vitest";
import {
  closingIncome,
  nearestSnapshot,
  yearEndSnapshot,
} from "@/lib/pure/investments/closing-figures";

const alex = { id: 1, name: "Alex" };
const sam = { id: 2, name: "Sam" };
const paid = (salary: number, bonus = 0, otherCash = 0) => ({
  salary,
  bonus,
  otherCash,
  recorded: true,
  typed: false,
  missingPay: false,
  jobs: [],
});
const noRecord = { ...paid(0), recorded: false };
const oneJobMissing = { ...paid(70000), missingPay: true };

describe("nearestSnapshot", () => {
  it("takes the snapshot nearer Dec 31, either side", () => {
    const before = { snapshotDate: "2025-12-20" };
    const after = { snapshotDate: "2026-01-02" };
    expect(nearestSnapshot("2025-12-31", [before, after])).toBe(after);
    expect(nearestSnapshot("2025-12-31", [before, undefined])).toBe(before);
    expect(nearestSnapshot("2025-12-31", [undefined, undefined])).toBe(
      undefined,
    );
  });
});

describe("closingIncome", () => {
  const worked = () => true;
  it("adds each person's cash other pay: 100,000 + 5,000 + 13,000", () => {
    expect(
      closingIncome(
        [{ person: alex, income: paid(100000, 5000, 13000) }],
        worked,
      ).estimate,
    ).toBe(118000);
  });

  it("adds everyone's pay when all of it is known", () => {
    expect(
      closingIncome(
        [
          { person: alex, income: paid(100000, 5000) },
          { person: sam, income: paid(60000) },
        ],
        worked,
      ).estimate,
    ).toBe(165000);
  });

  it.each([
    ["has no pay for the job held", null],
    ["has no record", noRecord],
    ["has no pay for one of two jobs", oneJobMissing],
  ])(
    "gives no part-total when one person %s, and names both",
    (_, samIncome) => {
      expect(
        closingIncome(
          [
            { person: alex, income: paid(100000) },
            { person: sam, income: samIncome },
          ],
          worked,
        ),
      ).toEqual({
        estimate: null,
        known: [{ name: "Alex", amount: 100000 }],
        missing: ["Sam"],
      });
    },
  );

  it("isn't held up by someone who didn't work", () => {
    expect(
      closingIncome(
        [
          { person: alex, income: paid(100000) },
          { person: sam, income: noRecord },
        ],
        (person) => person.id === alex.id,
      ),
    ).toMatchObject({ estimate: 100000, missing: [] });
  });

  it("is unknown, not $0, when nobody has pay; an entered $0 is known", () => {
    const nobody = [{ person: alex, income: noRecord }];
    expect(closingIncome(nobody, () => false).estimate).toBeNull();
    expect(closingIncome([], worked).estimate).toBeNull();
    expect(
      closingIncome([{ person: alex, income: paid(0) }], worked).estimate,
    ).toBe(0);
  });
});

describe("yearEndSnapshot", () => {
  const at = (snapshotDate: string) => ({ snapshotDate });
  it.each([
    [
      "the year's own, though January's is nearer",
      "2026-12-01",
      "2027-01-02",
      0,
    ],
    ["the nearer when the year has none", "2025-12-31", "2027-01-02", 1],
    ["last year's when it is nearer", "2025-12-31", "2028-06-01", 0],
  ])("takes %s", (_, before, after, pick) => {
    const both = [at(before), at(after)];
    expect(yearEndSnapshot("2026-12-31", both[0], both[1])).toBe(both[pick]);
  });

  it("is none with no snapshot", () => {
    expect(yearEndSnapshot("2026-12-31", undefined, undefined)).toBeUndefined();
  });
});
