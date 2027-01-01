/** The rows as stored (text figures), turned into what `performanceTotals` reads. */
import { describe, expect, it } from "vitest";
import { totalsInput } from "@/lib/pure/investments/performance-totals-input";
import { household, perfLookups } from "../../helpers/performance-household";

describe("totalsInput", () => {
  const { accounts } = household();
  const input = totalsInput(accounts, [], [...perfLookups.values()]);

  it("places each record by its account's type and whose money it is", () => {
    const placed = [
      { category: "401k/IRA", isRetirement: true },
      { category: "Brokerage", isRetirement: false },
      { category: "Brokerage", isRetirement: true },
    ];
    expect(input.accounts).toEqual(placed);
    expect(input.records).toEqual(
      placed.map((p) => expect.objectContaining(p)),
    );
  });

  it("reads the stored figures as numbers", () => {
    expect(input.records[0]).toMatchObject({
      year: 2025,
      beginningBalance: 1000,
      totalContributions: 100,
      employerContributions: 10,
      yearlyGainLoss: 50,
      fees: 5,
      endingBalance: 1145,
    });
  });
});
