import { describe, expect, it } from "vitest";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { planPeople } from "@/lib/pure/household/plan-people";

/** Who the plan from 2026 is for. Person 1 is the primary one; ids go in the order listed. */
const idsOf = (
  status: ReturnFilingStatus | null,
  born: readonly number[],
  working: readonly number[] = [],
) =>
  planPeople(
    born.map((year, i) => ({
      id: i + 1,
      dateOfBirth: `${year}-06-15`,
      isPrimaryUser: i === 0,
    })),
    { status, jobs: working.map((personId) => ({ personId })), year: 2026 },
  ).map((p) => p.id);

describe("planPeople", () => {
  it("one person, and a couple, married or not", () => {
    expect(idsOf("Single", [1957])).toEqual([1]);
    for (const status of ["MFJ", "Single", null] as const)
      expect(idsOf(status, [1957, 1963])).toEqual([1, 2]);
  });

  it("a child takes no part, beside a couple or a single parent", () => {
    expect(idsOf("MFJ", [1957, 1963, 2012])).toEqual([1, 2]);
    expect(idsOf("HOH", [1981, 2017])).toEqual([1]);
    expect(idsOf("Single", [1981, 2017], [1])).toEqual([1]);
  });

  it("a head of household's or surviving spouse's child in college takes no part", () => {
    for (const status of ["HOH", "QSS"] as const)
      expect(idsOf(status, [1981, 2008], [1])).toEqual([1]);
  });

  it("a head of household's partner with a job takes part", () => {
    expect(idsOf("HOH", [1981, 1983, 2015], [1, 2])).toEqual([1, 2]);
  });

  it("a third adult takes part only with a job in the plan", () => {
    expect(idsOf("MFJ", [1991, 1954, 1992])).toEqual([1, 3]);
    expect(idsOf("MFJ", [1991, 2006, 1992])).toEqual([1, 3]);
    expect(idsOf("MFJ", [1991, 1954, 1992], [1, 2])).toEqual([1, 2, 3]);
  });

  it("the primary person always takes part", () => {
    const young = [{ id: 7, dateOfBirth: "2010-01-01", isPrimaryUser: true }];
    const plan = { status: null, jobs: [], year: 2026 };
    expect(planPeople(young, plan)).toEqual(young);
    expect(planPeople([], plan)).toEqual([]);
  });
});
