/**
 * Answer key, the Retirement card's growth of $1. Worked by hand from the
 * rule, never read from `src/`. Invented ages and returns only.
 *
 * The rule: $1 grows by the plan's average return once a year, on the
 * whole balance, for each year from today's age to the retirement age.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { growthOfOneDollar } from "@/lib/pure/retirement/growth-of-one-dollar";

/** A dollar's growth multiplies any amount, so it is held well past the cent. */
const TOLERANCE = 0.000_001;

describe("answer key: growth of $1", () => {
  it("ret/HH60 [HH-60] each year's return is earned on the year before's balance", () => {
    // Age 62, retiring at 65, at 10%: 1 → 1.10 → 1.21 → 1.331.
    cents(growthOfOneDollar(0.1, 65 - 62), 1.331, TOLERANCE);
    // Age 30, retiring at 65, at 7%. 1.07² = 1.1449; squared, 1.07⁴ =
    // 1.31079601; × 1.07, 1.07⁵ = 1.40255173. Squared, 1.07¹⁰ =
    // 1.96715136; squared, 1.07²⁰ = 3.86968446; the two multiplied,
    // 1.07³⁰ = 7.61225504. × 1.07⁵, 1.07³⁵ = 10.67658…: $10.68.
    cents(growthOfOneDollar(0.07, 65 - 30), 10.68);
    // A 5% loss a year for two years: 0.95 × 0.95 = 0.9025.
    cents(growthOfOneDollar(-0.05, 2), 0.9025, TOLERANCE);
  });

  it("ret/HH60-none [HH-60] at or past the retirement age, $1 is $1", () => {
    cents(growthOfOneDollar(0.07, 0), 1, TOLERANCE);
    cents(growthOfOneDollar(0.07, 65 - 68), 1, TOLERANCE);
  });
});
