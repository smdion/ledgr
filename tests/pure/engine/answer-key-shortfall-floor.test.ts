/**
 * Answer key, the floor below which a year counts as funded. Worked by
 * hand from the rule, never read from `src/`. Invented needs only.
 *
 * The rule: a shortfall counts from the larger of $50 and 1% of the year's
 * need. The two meet at $50 ÷ 1% = $5,000 of need.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  gapUnmetNeedMaterial,
  shortfallFloor,
} from "@/lib/pure/engine/gap-year-draw";

describe("answer key: the shortfall floor", () => {
  it("engine/ENG24-floor [ENG-24] the larger of $50 and 1% of the need", () => {
    // 1% of 0 is 0 and of 3,000 is 30: under $50, so $50.
    cents(shortfallFloor(0), 50);
    cents(shortfallFloor(3_000), 50);
    // 1% of 5,000 is $50, the same as the minimum.
    cents(shortfallFloor(5_000), 50);
    // 1% of 5,100 is $51; of 64,000, $640.
    cents(shortfallFloor(5_100), 51);
    cents(shortfallFloor(64_000), 640);
  });

  it("engine/ENG24-gap [ENG-24] a gap year is short from its floor up", () => {
    const short = (need: number, unmetNeed: number) =>
      gapUnmetNeedMaterial({ need, unmetNeed });
    // 64,000 of need: the floor is $640.
    expect(short(64_000, 639.99)).toBe(false);
    expect(short(64_000, 640)).toBe(true);
    // 3,000 of need: $40 is more than 1% ($30) and under the $50 minimum.
    expect(short(3_000, 40)).toBe(false);
    expect(short(3_000, 50)).toBe(true);
  });
});
