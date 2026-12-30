import { describe, expect, it } from "vitest";
import { ESTIMATED_TAX_OWED_THRESHOLD } from "@/lib/config/estimated-tax";
import { withholdingShortfallNote } from "@/lib/pure/paycheck/withholding-shortfall";

const note = (withheld: number, owed: number, childrenEntered = false) =>
  withholdingShortfallNote(withheld, owed, { childrenEntered });

describe("withholdingShortfallNote", () => {
  it("speaks from the threshold of IRC 6654(e)(1) up, to the cent", () => {
    expect(ESTIMATED_TAX_OWED_THRESHOLD).toBe(1_000);
    expect(note(9_000.01, 10_000)).toBeNull();
    expect(note(9_000, 10_000)).toContain("about $1,000 short");
  });

  it("counts whole cents, not their floating-point rest", () => {
    // 1,100.10 - 100.10 is 999.9999999999999 in floating point.
    expect(note(100.1, 1_100.1)).toContain("about $1,000 short");
  });

  it("says nothing of too much withheld, or of a year with no tax", () => {
    expect(note(12_000, 10_000)).toBeNull();
    expect(note(0, 0)).toBeNull();
  });

  it("says which credits the amount owed has taken off", () => {
    expect(note(5_000, 10_000)).toContain(
      "Before any tax credits, about $10,000 is owed",
    );
    expect(note(5_000, 10_000, true)).toContain(
      "After any child tax credit and before other credits, about $10,000 is owed",
    );
  });
});
