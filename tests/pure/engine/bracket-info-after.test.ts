/** What a year's later draw reads once its first draw is taken. */
import { describe, expect, it } from "vitest";
import { bracketInfoAfter } from "@/lib/pure/engine/withdrawal-routing/bracket-info-after";
import type { DecumulationSlot } from "@/lib/pure/engine/types/routing";
import { makeAccountBalances } from "../fixtures/engine-fixtures";
import { noHeldRanking } from "../fixtures/no-held-ledger";
import { LTCG } from "./withdrawal-routing-helpers";

const slot = (
  category: DecumulationSlot["category"],
  traditionalWithdrawal: number,
  rothWithdrawal = 0,
): DecumulationSlot => ({
  category,
  withdrawal: traditionalWithdrawal + rothWithdrawal,
  traditionalWithdrawal,
  rothWithdrawal,
  cappedByAccount: false,
  cappedByTaxType: false,
  remainingNeed: 0,
});

describe("bracketInfoAfter", () => {
  const ranking = {
    ...noHeldRanking(makeAccountBalances({}), 2030),
    rothBasisAvailable: 50_000,
  };
  const info = {
    ltcgBrackets: LTCG,
    taxableSS: 1_000,
    ranking,
    magiBeforeThisDraw: 5_000,
    conversion: { source: 100_000 },
  };

  it("counts the draw's ordinary income, and takes it from what a conversion can use", () => {
    const after = bracketInfoAfter(info, [
      slot("ira", 20_000, 8_000),
      slot("401k", 10_000, 4_000),
      slot("hsa", 3_000),
    ]);
    // 20,000 + 10,000 + 3,000 is income. The HSA's 3,000 can't be converted.
    expect(after.taxableSS).toBe(34_000);
    expect(after.magiBeforeThisDraw).toBe(38_000);
    expect(after.conversion).toEqual({ source: 70_000 });
    // Only the Roth IRA's draw comes from its tax-free money.
    expect(after.ranking.rothBasisAvailable).toBe(42_000);
  });

  it("an empty draw changes nothing", () => {
    expect(bracketInfoAfter(info, [])).toEqual(info);
  });
});
