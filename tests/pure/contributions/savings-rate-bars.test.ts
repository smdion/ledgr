/**
 * The Financial Checkup's savings rate bars: the stored setting read as JSON text or a list,
 * and the light a rate gets, judged on whole percents (meetsRateTarget).
 */
import { describe, expect, it } from "vitest";
import {
  savingsRateBarsOf,
  savingsRateLevel,
} from "@/lib/pure/contributions/savings-rate-bars";

describe("savingsRateBarsOf", () => {
  it("reads JSON text and lists; a null bar is the default's", () => {
    expect(savingsRateBarsOf("[0.3, 0.2]")).toEqual([0.3, 0.2]);
    expect(savingsRateBarsOf([0.3, 0.2, 0.1])).toEqual([0.3, 0.2]);
    expect(savingsRateBarsOf([0.3, null])).toEqual([0.3, 0.15]);
  });

  it("reads anything else as the default bars", () => {
    for (const stored of [null, undefined, "{", "[0.3]", ["a", 0.1], 0.25])
      expect(savingsRateBarsOf(stored)).toEqual([0.25, 0.15]);
  });
});

describe("savingsRateLevel", () => {
  it("is green at or above the first bar, yellow at or above the second, red below", () => {
    // 24.96% rounds to 25%: it meets the first bar.
    expect(savingsRateLevel(0.2496, [0.25, 0.15])).toBe("green");
    expect(savingsRateLevel(0.2, [0.25, 0.15])).toBe("yellow");
    expect(savingsRateLevel(0.14, [0.25, 0.15])).toBe("red");
  });
});
