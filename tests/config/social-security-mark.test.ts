/** The one mark for a Social Security amount nobody entered: whose, and never for a typed $0. */
import { describe, it, expect } from "vitest";
import {
  notesBesideMark,
  socialSecurityMark,
} from "@/lib/config/display-labels/retirement-projection";

const person = (name: string, socialSecurityPia: string | null) => ({
  name,
  socialSecurityPia,
});

describe("socialSecurityMark", () => {
  it("is null once everyone's amount is entered, a typed $0 included", () => {
    expect(socialSecurityMark([])).toBeNull();
    expect(
      socialSecurityMark([person("Alex", "2000.00"), person("Sam", "0.00")]),
    ).toBeNull();
    expect(socialSecurityMark([person("Alex", "0")])).toBeNull();
  });

  it("names nobody for one person", () => {
    expect(socialSecurityMark([person("Alex", null)])).toBe(
      "Social Security not entered, so the plan counts no benefit at all. An admin can enter the amount, or 0 for none, on the Retirement page.",
    );
  });

  it("says whose is missing in a couple", () => {
    const mark = (alex: string | null, sam: string | null) =>
      socialSecurityMark([person("Alex", alex), person("Sam", sam)]);
    expect(mark("2000", null)).toBe(
      "Social Security not entered for Sam, so the plan counts no benefit of their own. An admin can enter the amount, or 0 for none, on the Retirement page.",
    );
    expect(mark(null, null)).toMatch(
      /^Social Security not entered for Alex and Sam, so/,
    );
  });

  it("is left out of the notes beside it, which stay in order", () => {
    const people = [person("Alex", "2000"), person("Sam", null)];
    const notes = ["First", socialSecurityMark(people)!, "Last"];
    expect(notesBesideMark(notes, people)).toEqual(["First", "Last"]);
    expect(notesBesideMark(["First"], undefined)).toEqual(["First"]);
  });
});
