/** A row's room after the cap pass: money already in is counted once. Invented figures. */
import { describe, expect, it } from "vitest";
import { limitHolder } from "@/lib/pure/contributions/joint-caps";
import { rowRooms } from "@/lib/pure/contributions/row-room";

// One person's 401k group: an ended job's row put in 20,000 (already in); two rows still paid
// ask 6,000 and 3,000. The pass's most for the paid rows, net of the 20,000: 4,500.
const rows = [
  { id: 1, personId: 1, accountType: "401k" },
  { id: 2, personId: 1, accountType: "401k" },
  { id: 3, personId: 1, accountType: "401k" },
  { id: 4, personId: 1, accountType: "brokerage" },
];
const byRow = new Map([
  [1, { annual: 20_000, maxEmployee: null }],
  [2, { annual: 6_000, maxEmployee: 4_500 }],
  [3, { annual: 3_000, maxEmployee: 4_500 }],
]);
const units = new Map([
  [2, 600],
  [3, 0],
]);
const roomOf = rowRooms(
  rows,
  byRow,
  (id) => units.get(id)!,
  (r) => r.id === 1,
);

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

  it("counts a joint row's room apart from a person's (limitHolder)", () => {
    expect(limitHolder({ personId: 1 })).toBe("person:1");
    expect(limitHolder({ personId: null })).toBe("joint");
  });

  it("gives nothing to a row with no bound", () => {
    expect(roomOf(rows[0]!)).toEqual({});
  });
});
