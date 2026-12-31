import { describe, it, expect } from "vitest";
import { sumBracketTax } from "@/lib/pure/tax/tax-brackets";

const BRACKETS = [
  { min: 0, max: 10000, rate: 0.1 },
  { min: 10000, max: 40000, rate: 0.12 },
  { min: 40000, max: 100000, rate: 0.22 },
  { min: 100000, max: null, rate: 0.24 },
];

describe("sumBracketTax", () => {
  it("zero income yields zero tax", () => {
    expect(sumBracketTax(0, BRACKETS)).toBe(0);
  });

  it("income within the first bracket", () => {
    expect(sumBracketTax(5000, BRACKETS)).toBe(500); // 5000 * 0.10
  });

  it("income exactly at a bracket boundary", () => {
    expect(sumBracketTax(100000, BRACKETS)).toBe(
      1000 + 30000 * 0.12 + 60000 * 0.22,
    );
  });

  it("income $1 past a bracket boundary crosses into the next bracket", () => {
    expect(sumBracketTax(100001, BRACKETS)).toBeCloseTo(
      1000 + 30000 * 0.12 + 60000 * 0.22 + 1 * 0.24,
      6,
    );
  });

  it("income in the open-ended top bracket", () => {
    expect(sumBracketTax(500000, BRACKETS)).toBeCloseTo(
      1000 + 30000 * 0.12 + 60000 * 0.22 + 400000 * 0.24,
      6,
    );
  });

  it("empty bracket list yields zero", () => {
    expect(sumBracketTax(50000, [])).toBe(0);
  });
});
