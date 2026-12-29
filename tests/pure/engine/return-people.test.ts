import { describe, expect, it } from "vitest";
import { countOnReturn, returnPeople } from "@/lib/pure/engine/return-people";
import { premiumYearHasEnrollee } from "@/lib/pure/engine/conversion-irmaa-cap";

const person = (personId: number, birthYear: number) => ({
  personId,
  birthYear,
  birthMonth: 1,
  medicarePartD: true,
});

/** A couple born 1966, and their child born 2012. */
const household = {
  filingStatus: "MFJ" as const,
  people: [person(1, 1966), person(2, 1966), person(3, 2012)],
  primaryPersonId: 1,
  perPersonBirthYears: [1966, 1966, 2012],
};
/** Someone born 1966, and their parent born 1950. */
const withParent = {
  ...household,
  people: [person(1, 1966), person(3, 1950)],
  perPersonBirthYears: [1966, 1950],
};

describe("the engine's return people", () => {
  it("a joint return counts the couple, not their child", () => {
    expect(returnPeople(household).map((p) => p.personId)).toEqual([1, 2]);
    expect(countOnReturn(household, 60, "taxAge65", 2026)).toBe(0);
    expect(countOnReturn(household, 60, "taxAge65", 2031)).toBe(2);
    // The child turns 65 in 2077, and still isn't on their parents' return.
    expect(countOnReturn(household, 60, "taxAge65", 2077)).toBe(2);
  });

  it("a Single return counts the primary person only", () => {
    const single = { ...withParent, filingStatus: "Single" as const };
    expect(countOnReturn(single, 60, "taxAge65", 2026)).toBe(0);
    expect(
      countOnReturn({ ...single, primaryPersonId: 3 }, 76, "taxAge65", 2026),
    ).toBe(1);
  });

  it("a Single return counts the chosen filer; one naming nobody: the primary person", () => {
    const filedBy = (returnFilerPersonId: number) => ({
      ...withParent,
      filingStatus: "HOH" as const,
      returnFilerPersonId,
    });
    expect(countOnReturn(filedBy(3), 60, "taxAge65", 2026)).toBe(1);
    expect(countOnReturn(filedBy(9), 60, "taxAge65", 2026)).toBe(0);
  });

  it("the IRMAA cap's enrollee is someone on the return", () => {
    expect(premiumYearHasEnrollee(household, 2028)).toBe(false);
    expect(premiumYearHasEnrollee(household, 2029)).toBe(true);
  });

  it("one input asked again reads its fields as they are now", () => {
    const input = { ...household };
    expect(returnPeople(input).map((p) => p.personId)).toEqual([1, 2]);
    expect(returnPeople(input)).toBe(returnPeople(input));
    input.filingStatus = "Single" as never;
    expect(returnPeople(input).map((p) => p.personId)).toEqual([1]);
    input.primaryPersonId = 3;
    expect(returnPeople(input).map((p) => p.personId)).toEqual([3]);
  });

  it("with no people sent, the household's representative age", () => {
    const none = { ...household, people: [], perPersonBirthYears: undefined };
    expect(countOnReturn(none, 66, "taxAge65", 2026)).toBe(1);
  });
});
