/** A saved lump sum and a year's withdrawal choices, as a projection reads them. */
import { describe, expect, it } from "vitest";
import {
  decumulationOverrideArraySchema,
  lumpSumSchema,
} from "@/lib/pure/engine/types/overrides.schema";

describe("a saved lump sum", () => {
  const sum = (targetAccount: string, targetParentCategory?: string) =>
    lumpSumSchema.parse([
      { amount: 1000, targetAccount, targetParentCategory },
    ])![0]!.targetParentCategory;

  it("is Portfolio money only in a brokerage account", () => {
    expect(sum("brokerage", "Portfolio")).toBe("Portfolio");
    expect(sum("401k", "Portfolio")).toBe("Retirement");
  });

  it("keeps none where none was chosen", () => {
    expect(sum("brokerage")).toBeUndefined();
  });

  it("is refused at $0", () => {
    expect(
      lumpSumSchema.safeParse([{ amount: 0, targetAccount: "401k" }]).success,
    ).toBe(false);
  });
});

describe("a year's Roth-or-Traditional preference", () => {
  it("drops a key that names no account type", () => {
    const [year] = decumulationOverrideArraySchema.parse([
      {
        year: 2040,
        withdrawalTaxPreference: { "401k": "roth", notAType: "roth" },
      },
    ])!;
    expect(year!.withdrawalTaxPreference).toEqual({ "401k": "roth" });
  });
});
