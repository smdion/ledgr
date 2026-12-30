import { describe, it, expect } from "vitest";
import { mixIssueOf } from "@/lib/pure/simulation/growth-model";

const active = new Set([1, 2]);

describe("mixIssueOf", () => {
  it("is none for rows that add to 100% on active classes", () => {
    expect(
      mixIssueOf([{ age: 40, allocations: { 1: 0.6, 2: 0.4 } }], active),
    ).toBe("none");
  });
  it("accepts the rounding of a third stored at 6 decimals", () => {
    expect(
      mixIssueOf(
        [{ age: 40, allocations: { 1: 0.333333, 2: 0.333333, 3: 0.333333 } }],
        new Set([1, 2, 3]),
      ),
    ).toBe("none");
  });
  it("names no rows, a gone class and an age off 100%", () => {
    expect(mixIssueOf([], active)).toBe("no_rows");
    expect(
      mixIssueOf([{ age: 40, allocations: { 1: 0.5, 9: 0.5 } }], active),
    ).toBe("gone_class");
    expect(
      mixIssueOf(
        [
          { age: 40, allocations: { 1: 0.6, 2: 0.4 } },
          { age: 60, allocations: { 1: 0.4, 2: 0.4 } },
        ],
        active,
      ),
    ).toBe("off_100");
  });
});
