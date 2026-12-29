import { describe, it, expect } from "vitest";
import {
  buildSocialSecurityEntries,
  type SsPerson,
} from "@/lib/pure/retirement/social-security-entries";

// Everyone is born in 1963, so their full retirement age (FRA) is 67. Each amount is the monthly
// benefit at that age (the PIA); the expected figures come from the law, worked by hand:
// 42 USC 402(q) (early), 402(w) (delayed), 402(b), (c) and (k)(3) (spousal).
function person(overrides: Partial<SsPerson> = {}): SsPerson {
  return {
    personId: 1,
    name: "P1",
    birthYear: 1963,
    dateOfBirth: "1963-06-15",
    socialSecurityPia: "2000",
    ssStartAge: 67,
    ...overrides,
  };
}

describe("buildSocialSecurityEntries", () => {
  it("adjusts a person's amount for their start age: 70% at 62, all of it at 67, 124% at 70", () => {
    const yearly = (ssStartAge: number) =>
      buildSocialSecurityEntries(
        [person({ socialSecurityPia: "3000", ssStartAge })],
        "Single",
      )[0]!.annualAmount;
    expect(yearly(62)).toBeCloseTo(25_200, 2);
    expect(yearly(67)).toBe(36_000);
    expect(yearly(70)).toBeCloseTo(44_640, 2);
  });

  it("a one-earner couple: the spouse with no benefit gets half, $18,000, at full age", () => {
    const [worker, spouse] = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "3000", ssStartAge: 62 }),
        person({ personId: 2, socialSecurityPia: null, ssStartAge: 67 }),
      ],
      "MFJ",
    );
    expect(worker!.annualAmount).toBeCloseTo(25_200, 2);
    expect(spouse!.annualAmount).toBeCloseTo(18_000, 2);
  });

  it("the same spouse at 62 gets 32.5%, $11,700", () => {
    const [, spouse] = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "3000", ssStartAge: 62 }),
        person({ personId: 2, socialSecurityPia: "0", ssStartAge: 62 }),
      ],
      "MFJ",
    );
    expect(spouse!.annualAmount).toBeCloseTo(11_700, 2);
  });

  it("no amount, or $0, pays nothing of their own", () => {
    const entries = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: null }),
        person({ personId: 2, socialSecurityPia: "0" }),
      ],
      "MFJ",
    );
    expect(entries.map((e) => e.annualAmount)).toEqual([0, 0]);
  });

  it("MFJ + 2: the low earner is raised to 50% of the worker's PIA", () => {
    const [alex, sam] = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "4000", ssStartAge: 62 }),
        person({ personId: 2, socialSecurityPia: "1800", ssStartAge: 67 }),
      ],
      "MFJ",
    );
    // Alex: $48,000 × 0.70. Half of Sam's $21,600 is less than Alex's own.
    expect(alex!.annualAmount).toBeCloseTo(33_600, 2);
    // Sam: own $21,600, plus the excess of $24,000 over it.
    expect(sam!.annualAmount).toBeCloseTo(24_000, 2);
  });

  it("MFJ + 2: own plus reduced excess for an early claimer", () => {
    // Own PIA $12,000, at 62: 12,000 × 0.70 = 8,400.
    // Excess: 0.5 × 48,000 − 12,000 = 12,000, × 0.65 at 62 = 7,800. Total 16,200.
    const [low] = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "1000", ssStartAge: 62 }),
        person({ personId: 2, socialSecurityPia: "4000", ssStartAge: 62 }),
      ],
      "MFJ",
    );
    expect(low!.annualAmount).toBeCloseTo(16_200, 2);
  });

  // The excess starts when the worker files (42 USC 402(b)(1), 402(r)(1);
  // POMS GN 00204.035): own only until then.
  it("MFJ + 2: the spousal top-up starts in the worker's filing year", () => {
    const [, sam] = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "4000", ssStartAge: 70 }),
        person({ personId: 2, socialSecurityPia: "1800", ssStartAge: 67 }),
      ],
      "MFJ",
    );
    expect(sam!.annualAmount).toBe(21_600);
    // The worker (born 1963) files at 70 in 2033; Sam is past FRA then, so
    // 50% × $48,000 unreduced, from June 2033 (the worker's birth month).
    expect(sam!.fromSpouseFiling).toEqual({
      year: 2033,
      month: 6,
      annualAmount: 24_000,
    });
  });

  it("does not apply spousal math on a one-person return, or to a couple's child", () => {
    const single = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "4000" }),
        person({ personId: 2, socialSecurityPia: "1800" }),
      ],
      "HOH",
    );
    expect(single[1]!.annualAmount).toBe(21_600);

    const three = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "4000" }),
        person({ personId: 2, socialSecurityPia: "1800" }),
        person({
          personId: 3,
          birthYear: 1995,
          dateOfBirth: "1995-06-15",
          socialSecurityPia: "1000",
        }),
      ],
      "MFJ",
    );
    // Half of 4,000 is 2,000 a month for the spouse; the child keeps their own 1,000.
    expect(three.map((e) => e.annualAmount)).toEqual([48_000, 24_000, 12_000]);
  });

  it("ssStartAgeDelta shifts every claiming age (clamped at 70) and re-derives amounts", () => {
    const [a, b] = buildSocialSecurityEntries(
      [
        person({ personId: 1, socialSecurityPia: "4000", ssStartAge: 62 }),
        person({ personId: 2, socialSecurityPia: "1500", ssStartAge: 69 }),
      ],
      "Single",
      3, // delay everyone 3 years
    );
    expect(a!.startAge).toBe(65); // 62 + 3
    expect(b!.startAge).toBe(70); // 69 + 3, clamped at 70
    // 24 months early at 5/9% each.
    expect(a!.annualAmount).toBeCloseTo(48_000 * (1 - 24 * (5 / 9 / 100)), 0);
    // 36 months late at 2/3% each: 18,000 × 1.24.
    expect(b!.annualAmount).toBeCloseTo(22_320, 2);
  });
});
