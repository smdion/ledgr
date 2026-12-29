/** A row's room after the cap pass: money already in is counted once. Invented figures. */
import { describe, expect, it } from "vitest";
import { rowRooms } from "@/lib/pure/contributions/row-room";

// One person's 401k group: an ended job's row put in 20,000 (already in); two rows still paid
// ask 6,000 and 3,000. The pass's most for the paid rows, net of the 20,000: 4,500.
const own = { personId: 1, performanceAccountId: null };
const rows = [
  { id: 1, ...own, accountType: "401k" },
  { id: 2, ...own, accountType: "401k" },
  { id: 3, ...own, accountType: "401k" },
  { id: 4, ...own, accountType: "brokerage" },
];
const byRow = new Map([
  [1, { annual: 20_000, maxEmployee: null }],
  [2, { annual: 6_000, maxEmployee: 4_500 }],
  [3, { annual: 3_000, maxEmployee: 4_500 }],
]);
const toCome = new Map([
  [1, { money: 0, value: 10, unit: 0 }],
  [2, { money: 6_000, value: 10, unit: 600 }],
  [3, { money: 3_000, value: 0, unit: 0 }],
]);
const roomOf = rowRooms(rows, byRow, (id) => toCome.get(id)!);

describe("rowRooms", () => {
  it("takes off the other rows still paid, not the money already in again", () => {
    // 4,500 − 3,000 = 1,500 of room: 2.5 units of 600.
    expect(roomOf(rows[1]!)).toEqual({
      othersInGroup: 23_000,
      room: 1_500,
      yearUnit: 600,
      maxValue: 2.5,
    });
  });

  it("a once-a-year amount partly in takes the rest from the room", () => {
    // $6,000 a year, $2,000 of it in: $4,000 to come. A room of $5,500 takes it to $7,500.
    const ira = { id: 1, ...own, accountType: "ira" };
    const of = rowRooms(
      [ira],
      new Map([[1, { annual: 6_000, maxEmployee: 5_500 }]]),
      () => ({ money: 4_000, value: 6_000, unit: 1 }),
    );
    expect(of(ira)).toMatchObject({ room: 5_500, maxValue: 7_500 });
  });

  it("carries the unit, so a value times it is the money put in this year", () => {
    expect(roomOf(rows[1]!).yearUnit! * 7).toBe(4_200);
  });

  it("can read below 0, and has no most in its own terms with no unit", () => {
    expect(roomOf(rows[2]!)).toEqual({
      othersInGroup: 26_000,
      room: -1_500,
      yearUnit: 0,
    });
  });

  it("takes off a joint account's own other rows, not another joint account's", () => {
    // Two joint IRAs, each held to 7,500: account 7 holds 3,000 and 2,000, account 8 holds 7,500.
    const joint = (id: number, performanceAccountId: number) => ({
      id,
      personId: null,
      performanceAccountId,
      accountType: "ira",
    });
    const jointRows = [joint(1, 7), joint(2, 7), joint(3, 8)];
    const verdicts = new Map(
      [3_000, 2_000, 7_500].map((annual, k) => [
        k + 1,
        { annual, maxEmployee: 7_500 },
      ]),
    );
    const of = rowRooms(jointRows, verdicts, (id) => {
      const { annual } = verdicts.get(id)!;
      return { money: annual, value: annual, unit: 1 };
    });
    expect(jointRows.map((r) => of(r).maxValue)).toEqual([5_500, 4_500, 7_500]);
    expect(jointRows.map((r) => of(r).othersInGroup)).toEqual([
      2_000, 3_000, 0,
    ]);
  });

  it("gives nothing to a row with no bound", () => {
    expect(roomOf(rows[0]!)).toEqual({});
  });
});
