/** The search with `near` gives the plain search's answer to the last bit, in fewer tests. */
import { describe, expect, it } from "vitest";
import { largestFit } from "@/lib/pure/contributions/largest-fit";

/** Every halving tried. */
function plainSearch(hi: number, fits: (x: number) => boolean): number {
  if (fits(hi)) return hi;
  let lo = 0;
  let top = hi;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + top) / 2;
    if (fits(mid)) lo = mid;
    else top = mid;
  }
  return lo;
}

/** Money under a limit beside employer money: `at0`, plus a match of `rate` of the money. */
const under = (limit: number, at0: number, rate: number) => (x: number) =>
  x + at0 + rate * x <= limit;

describe("largestFit", () => {
  it.each([
    ["employer money on a half cent", 4_400, 256.145],
    ["employer money near the limit", 72_000, 71_751.125],
    ["no employer money", 24_500, 0],
    ["employer money at the limit", 4_400, 4_400],
  ])("%s: the same answer to the last bit", (_, limit, employer) => {
    const fits = under(limit, employer, 0);
    expect(largestFit(limit, fits, limit - employer)).toBe(
      plainSearch(limit, fits),
    );
  });

  it("limits, employer money and matches across the range: the same answer", () => {
    for (let k = 1; k <= 2_000; k++) {
      const limit = 1 + ((k * 7_919.37) % 90_000);
      const at0 = limit * ((k * 0.6180339887) % 1);
      const rate = k % 3 === 0 ? 0 : (k % 11) / 10;
      const fits = under(limit, at0, rate);
      expect(largestFit(limit, fits, limit - at0)).toBe(
        plainSearch(limit, fits),
      );
    }
  });

  it("a wrong `near` changes nothing", () => {
    const fits = under(1_000, 100, 0.5);
    for (const near of [-50, 0, 300, 600, 999, 5_000, Infinity])
      expect(largestFit(1_000, fits, near)).toBe(plainSearch(1_000, fits));
  });

  it("the top fits: the top", () => {
    expect(largestFit(10, () => true, 4)).toBe(10);
  });

  it("a right `near` settles most halvings", () => {
    let tried = 0;
    const fits = under(4_400, 256.145, 0);
    largestFit(4_400, (x) => (tried++, fits(x)), 4_400 - 256.145);
    expect(tried).toBeLessThan(20);
  });
});
