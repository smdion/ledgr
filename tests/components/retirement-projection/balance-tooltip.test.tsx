/**
 * A balance column's tooltip, before and after retirement: where the year started and ended, and
 * a change that is the difference between the two.
 *
 * $100,000 on January 1, 2026, $10,000 put in each year, and 7% on both: 110,000 × 1.07 =
 * $117,700 at the end of 2026 and 127,700 × 1.07 = $136,639 at the end of 2027, $8,939 of it
 * growth. At 3% inflation those are 117,700 ÷ 1.03 = $114,271.84 and 136,639 ÷ 1.03² =
 * $128,795.36 in today's dollars: $14,523.52 more. The year's flows in its own prices are
 * (10,000 + 8,939) ÷ 1.03 = $18,387.38, so listing them as the change's parts would not add up.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import {
  balanceItems,
  balanceTooltip,
} from "@/components/retirement-projection/table/balance-tooltip.model";
import { renderTooltip } from "@/components/retirement-projection/tooltip-renderer";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { computeColumnChange } from "@/lib/pure/simulation/column-change";
import { viewDeflator } from "@/lib/pure/simulation/dollars";
import type { DollarBasis } from "@/lib/config/enum-values";

const year = {
  year: 2027,
  phase: "accumulation",
  proRateFraction: null,
  returnRate: 0.07,
  annualizedReturnRate: 0.07,
};

function tooltip(
  mode: DollarBasis,
  over: Partial<typeof year> = {},
  withdrawal = 0,
) {
  const deflate = viewDeflator(mode, {
    planStart: { year: 2026, yearShareLeft: 1 },
    annualInflation: 0.03,
  });
  const splits = [
    {
      name: "Alex 401(k)",
      category: "401k",
      taxType: "preTax",
      balance: 136_639,
      contribution: 10_000,
      growth: 8_939,
      withdrawal,
    },
  ];
  const data = balanceTooltip({
    label: "401(k)",
    percent: 100,
    // eslint-disable-next-line no-restricted-syntax -- a year with only the fields the tooltip reads
    yearRow: { ...year, ...over } as unknown as EngineYearProjection,
    column: computeColumnChange({
      deflate,
      balance: 136_639,
      year: 2027,
      prev: { balance: 117_700, year: 2026 },
      splitContribution: 10_000,
      splitGrowth: 8_939,
      splitWithdrawal: withdrawal,
    }),
    items: balanceItems(splits, 2027, deflate),
  });
  return render(renderTooltip(data)).container.textContent;
}

describe("balanceTooltip", () => {
  it("says where the year started and ended, in words, and the change between them", () => {
    const text = tooltip("real");
    expect(text).toContain(
      "Start of year: $114,271.84 → End of year: $128,795.36",
    );
    expect(text).toContain("Change: +$14,523.52");
    expect(text).not.toMatch(/BoY|EoY/);
  });

  it("lists each account's own flows, never as a sum of the change", () => {
    expect(tooltip("real")).toMatch(/Change: \+\$14,523\.52(?!\s*\()/);
    expect(tooltip("real")).toContain("contrib+$9,708.74");
    expect(tooltip("nominal")).toContain("Change: +$18,939.00");
  });

  it("shows money taken out in a working year too", () => {
    const drawn = tooltip("nominal", {}, 9_000);
    expect(drawn).toContain("withdrawn-$9,000.00");
    expect(drawn).toContain("Withdrawn: -$9,000.00");
    expect(tooltip("nominal")).not.toMatch(/withdrawn/i);
  });

  it("names the yearly return with no months left, and in no whole year", () => {
    expect(tooltip("nominal", { returnRate: 0 })).toContain(
      "0.0% return (7.0% annual)",
    );
    expect(tooltip("nominal")).toContain("7.0% return");
    expect(tooltip("nominal")).not.toContain("annual");
  });
});
