import { describe, expect, it } from "vitest";
import { returnPersonIds } from "@/lib/pure/tax/return-people";

/** A couple, and their child. */
const couple = [
  { id: 1, birthYear: 1980, isPrimary: true },
  { id: 2, birthYear: 1982 },
];
const child = { id: 3, birthYear: 2012 };

describe("returnPersonIds", () => {
  it("a joint return holds the couple, not a child listed before them", () => {
    expect(returnPersonIds("MFJ", [child, ...couple], [3])).toEqual([1, 2]);
  });

  it("a joint return of one or two people holds them", () => {
    expect(returnPersonIds("MFJ", couple.slice(0, 1), [1])).toEqual([1]);
    expect(returnPersonIds("MFJ", couple, [1])).toEqual([1, 2]);
  });

  it("a one-person return holds its filer, else the first person", () => {
    for (const status of ["Single", "HOH", "QSS"])
      expect(returnPersonIds(status, [...couple, child], [2])).toEqual([2]);
    expect(returnPersonIds("Single", [...couple, child], [9])).toEqual([1]);
    expect(returnPersonIds("Single", [], [1])).toEqual([]);
  });

  it("the chosen filer first, then the primary person", () => {
    const everyone = [...couple, child];
    expect(returnPersonIds("HOH", everyone, [2, 1])).toEqual([2]);
    // Unset, or a chosen id naming nobody: the primary person files.
    expect(returnPersonIds("HOH", everyone, [null, 2])).toEqual([2]);
    expect(returnPersonIds("HOH", everyone, [9, 2])).toEqual([2]);
    // The choice doesn't touch a joint return.
    expect(returnPersonIds("MFJ", everyone, [3, 1])).toEqual([1, 2]);
  });

  it("with no known status, everyone", () => {
    expect(returnPersonIds(null, [...couple, child], [1])).toEqual([1, 2, 3]);
    expect(returnPersonIds("W4-only", [...couple, child], [1])).toEqual([
      1, 2, 3,
    ]);
  });
});
