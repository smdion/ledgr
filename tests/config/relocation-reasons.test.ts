import { describe, expect, it } from "vitest";
import {
  RELOCATION_SIDES,
  YEAR_ADJUSTMENT_GAPS,
  type LargePurchaseReadField,
  type RelocationReason,
  type RelocationRefusal,
} from "@/lib/config/relocation-reasons";
import {
  relocationRefusalText,
  relocationReasonText,
  yearAdjustmentGapLabel,
} from "@/lib/config/display-labels/relocation";

const typedBelowZero = (
  side: (typeof RELOCATION_SIDES)[number],
  monthly: number,
): RelocationReason => ({ kind: "typed-amount-below-zero", side, monthly });
const gap = (
  year: number,
  kind: (typeof YEAR_ADJUSTMENT_GAPS)[number],
): RelocationReason => ({ kind: "year-adjustment-gap", year, gap: kind });
const leftOut = (
  names: string[],
  year: number,
  net: number,
): RelocationReason => ({ kind: "large-purchase-left-out", names, year, net });
const beforeMove = (
  name: string,
  year: number,
  moveYear: number,
): RelocationReason => ({
  kind: "large-purchase-before-move",
  name,
  year,
  moveYear,
});
const fieldRead = (
  name: string,
  field: LargePurchaseReadField,
  stored: number,
  read: number,
): RelocationReason => ({
  kind: "large-purchase-field-read",
  name,
  field,
  stored,
  read,
});
const fix = "To change it, remove the purchase and add it again.";

describe("relocationReasonText", () => {
  it.each([
    [
      typedBelowZero("current", -500),
      "The Current Budget's custom amount, -$500.00 a month, is below $0, so it spends its Budget Profile. Enter $0 or more, or clear it.",
    ],
    [
      typedBelowZero("relocation", -0.5),
      "The Relocation Budget's custom amount, -$0.50 a month, is below $0, so it spends its Budget Profile. Enter $0 or more, or clear it.",
    ],
    [
      gap(2027, "profile-gone"),
      "The 2027 year adjustment names a Budget Profile that no longer exists, so 2027 spends the relocation budget. Pick a Budget Profile or type an amount for 2027.",
    ],
    [
      gap(2027, "no-column"),
      "The 2027 year adjustment names a Budget Profile but no column, so 2027 spends the relocation budget. Pick a column or type an amount for 2027.",
    ],
    [
      gap(2029, "negative-amount"),
      "The 2029 year adjustment's typed amount is below $0, so 2029 spends the relocation budget. Type $0 or more, or pick a Budget Profile for 2029.",
    ],
    [
      { kind: "fi-not-reached-by-retirement", moveYear: null } as const,
      "Moving now, your investments don't reach the relocation FI target by retirement.",
    ],
    [
      { kind: "fi-not-reached-by-retirement", moveYear: 2030 } as const,
      "Moving in 2030, your investments don't reach the relocation FI target by retirement.",
    ],
    [
      leftOut(["Hut"], 2070, -500),
      `Large purchase "Hut": its $500.00 cash paid in 2070 isn't in the FI projection's balances, because 2070 is past the projection's last year.`,
    ],
    [
      leftOut(["House", "Cabin"], 2071, 25000),
      `Large purchase "House, Cabin": its $25,000.00 net sale gain in 2071 isn't in the FI projection's balances, because 2071 is past the projection's last year.`,
    ],
    [
      beforeMove("Lake house", 2029, 2030),
      `Large purchase "Lake house" is dated before a move in 2030, so that move doesn't count it. To include it, date it 2030 or later.`,
    ],
    [
      beforeMove(" ", 2029, 2030),
      "The 2029 large purchase with no name is dated before a move in 2030, so that move doesn't count it. To include it, date it 2030 or later.",
    ],
    [
      fieldRead("Cabin", "purchasePrice", -5000, 0),
      `Large purchase "Cabin", Purchase Price: -$5,000.00. An amount is $0 or more, so it counts as $0.00. ${fix}`,
    ],
    [
      fieldRead("Cabin", "downPaymentPercent", 1.5, 1),
      `Large purchase "Cabin", Down Payment: 150%. A rate is 0% to 100%, so it counts as 100%. ${fix}`,
    ],
    [
      fieldRead("Cabin", "loanRate", -0.01, 0),
      `Large purchase "Cabin", Loan Rate: -1%. A rate is 0% to 100%, so it counts as 0%. ${fix}`,
    ],
    [
      fieldRead("Cabin", "loanTermYears", 7.5, 8),
      `Large purchase "Cabin", Loan Term: 7.5 years. A term is a whole number of years from 0 to 50, so it counts as 8 years. ${fix}`,
    ],
    [
      fieldRead("Cabin", "ongoingMonthlyCost", -20, 0),
      `Large purchase "Cabin", Ongoing Monthly Cost: -$20.00. An amount is $0 or more, so it counts as $0.00. ${fix}`,
    ],
    [
      fieldRead("Cabin", "saleProceeds", -0.5, 0),
      `Large purchase "Cabin", Sale Proceeds: -$0.50. An amount is $0 or more, so it counts as $0.00. ${fix}`,
    ],
    [
      fieldRead("Boat", "loanTermYears", -1, 0),
      `Large purchase "Boat", Loan Term: -1 year. A term is a whole number of years from 0 to 50, so it counts as 0 years. ${fix}`,
    ],
  ])("words %j", (reason, text) => {
    expect(relocationReasonText(reason)).toBe(text);
  });
});

describe("relocationRefusalText", () => {
  it.each<[RelocationRefusal, string]>([
    [
      {
        kind: "move-after-retirement",
        moveYear: 2060,
        retirementYear: 2055,
        latestYear: 2054,
      },
      "Planned Move Year: 2060 isn't before you retire in 2055, and Relocation doesn't cover a move after retirement. Enter 2054 or earlier, or clear it.",
    ],
    [
      { kind: "purchase-before-move", name: "Hut", year: 2029, moveYear: 2030 },
      'Purchase Year: Large purchase "Hut" is dated 2029, before the Planned Move Year, 2030. Remove it and add it again dated 2030 or later, or plan the move for 2029 or earlier.',
    ],
    [
      { kind: "purchase-loan-no-term", name: "Boat", year: 2030 },
      'Loan Term: Large purchase "Boat" is financed with no term. Remove it and add it again with a term of 1 year or more.',
    ],
  ])("names the field to fix: %j", (refusal, text) => {
    expect(relocationRefusalText(refusal)).toBe(text);
  });
});

describe("yearAdjustmentGapLabel", () => {
  it.each([
    ["negative-amount", "-$200.00/mo, below $0: spends the budget"],
    ["profile-gone", "Budget Profile not found"],
    ["no-column", "New City, no column"],
  ] as const)("gives the chip for %s", (kind, label) => {
    expect(
      yearAdjustmentGapLabel(kind, {
        typed: "-$200.00/mo",
        profileName: "New City",
      }),
    ).toBe(label);
  });
});

describe("every relocation reason", () => {
  const every: RelocationReason[] = [
    ...RELOCATION_SIDES.map((side) => typedBelowZero(side, -1)),
    ...YEAR_ADJUSTMENT_GAPS.map((kind) => gap(2030, kind)),
    { kind: "fi-not-reached-by-retirement", moveYear: null },
    leftOut(["Car"], 2040, -1),
    beforeMove("Car", 2029, 2030),
    fieldRead("Car", "loanRate", 2, 1),
  ];

  it("has its own sentence, for each side, each gap, the FI target and each large purchase note", () => {
    const texts = every.map(relocationReasonText);
    expect(new Set(texts).size).toBe(every.length);
    for (const text of texts) expect(text).toMatch(/^[A-Z].*\.$/);
  });
});
