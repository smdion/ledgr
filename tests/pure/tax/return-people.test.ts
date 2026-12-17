import { describe, expect, it } from "vitest";
import { returnPersonIds } from "@/lib/pure/tax/return-people";

/** A couple stored as each other's spouse, and a parent with no spouse stored. */
const pair = [
  { id: 1, spouseId: 2 },
  { id: 2, spouseId: 1 },
];
const parent = { id: 3, spouseId: null };

describe("returnPersonIds", () => {
  it("a joint return holds the stored pair, not another adult", () => {
    expect(returnPersonIds("MFJ", [parent, ...pair], 3)).toEqual([1, 2]);
  });

  it("a joint return of three with no pair stored holds nobody", () => {
    const unlinked = [{ id: 1 }, { id: 2 }, parent];
    expect(returnPersonIds("MFJ", unlinked, 1)).toEqual([]);
  });

  it("a joint return of one or two people holds them", () => {
    expect(returnPersonIds("MFJ", [{ id: 4 }], 4)).toEqual([4]);
    expect(returnPersonIds("MFJ", [{ id: 4 }, { id: 5 }], 4)).toEqual([4, 5]);
  });

  it("a one-person return holds its filer, else the first person", () => {
    for (const status of ["Single", "HOH", "QSS"])
      expect(returnPersonIds(status, [...pair, parent], 2)).toEqual([2]);
    expect(returnPersonIds("Single", [...pair, parent], 9)).toEqual([1]);
    expect(returnPersonIds("Single", [], 1)).toEqual([]);
  });

  it("with no known status, everyone", () => {
    expect(returnPersonIds(null, [...pair, parent], 1)).toEqual([1, 2, 3]);
    expect(returnPersonIds("W4-only", [...pair, parent], 1)).toEqual([1, 2, 3]);
  });
});
