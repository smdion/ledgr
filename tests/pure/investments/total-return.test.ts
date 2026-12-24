import { describe, it, expect } from "vitest";
import {
  monthEndPrices,
  totalReturnSeries,
} from "@/lib/pure/investments/total-return";

const c = (date: string, close: number, divCash = 0, splitFactor = 1) => ({
  date,
  close,
  divCash,
  splitFactor,
});

const ratio = (s: ReturnType<typeof totalReturnSeries>, a: string, b: string) =>
  s.get(b)!.adjClose / s.get(a)!.adjClose;

describe("totalReturnSeries", () => {
  it("plain days follow the close", () => {
    const s = totalReturnSeries([c("2026-10-29", 100), c("2026-10-30", 102)]);
    expect(ratio(s, "2026-10-29", "2026-10-30")).toBeCloseTo(1.02, 10);
    expect(s.get("2026-10-30")!.close).toBe(102);
  });

  it("a distribution isn't a loss", () => {
    const s = totalReturnSeries([c("2026-10-29", 100), c("2026-10-30", 95, 5)]);
    expect(ratio(s, "2026-10-29", "2026-10-30")).toBeCloseTo(1, 10);
  });

  it("a split isn't a loss", () => {
    const s = totalReturnSeries([
      c("2026-10-29", 100),
      c("2026-10-30", 50, 0, 2),
    ]);
    expect(ratio(s, "2026-10-29", "2026-10-30")).toBeCloseTo(1, 10);
  });

  it("a later distribution never changes earlier days' ratios", () => {
    const base = [c("2026-10-28", 100), c("2026-10-29", 101)];
    const before = totalReturnSeries(base);
    const after = totalReturnSeries([...base, c("2026-10-30", 96, 5)]);
    expect(ratio(after, "2026-10-28", "2026-10-29")).toBe(
      ratio(before, "2026-10-28", "2026-10-29"),
    );
  });
});

describe("monthEndPrices", () => {
  it("takes each month's last day, the newest month's newest day, distributions reinvested", () => {
    const prices = monthEndPrices([
      c("2026-09-29", 99),
      c("2026-09-30", 100),
      // $1 paid out on a $100 fund that closes at $101: up 2% that day.
      c("2026-10-15", 101, 1),
      c("2026-10-30", 101),
      c("2026-11-02", 202),
    ]);
    expect([...prices.keys()]).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(prices.get("2026-10")! / prices.get("2026-09")!).toBeCloseTo(
      1.02,
      10,
    );
    expect(prices.get("2026-11")! / prices.get("2026-10")!).toBeCloseTo(2, 10);
  });

  it("has no month for no closes", () => {
    expect(monthEndPrices([]).size).toBe(0);
  });
});
