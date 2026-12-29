/** The bulk Roth-basis form groups accounts by owner: two people who share a
 *  name are two groups, never one. */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BulkRothBasisForm } from "@/app/(dashboard)/tax-buckets/tax-buckets-bulk-basis";
import type { AccountAnalysisEntry } from "@/lib/pure/accounts/tax-buckets/tax-bucket-analysis";

const entry = (
  performanceAccountId: number,
  ownerPersonId: number,
): AccountAnalysisEntry => ({
  performanceAccountId,
  portfolioAccountIds: [performanceAccountId],
  ownerPersonId,
  ownerName: "Alex",
  category: "ira",
  taxType: "taxFree",
  displayName: `Roth IRA ${performanceAccountId}`,
  balance: 1000,
  slices: [],
  ruleOf55: null,
  rothBasisMeta: {
    year: 2026,
    contributionBasis: 100,
    conversionBasis: 0,
    isSeeded: false,
    updatedAt: "2026-01-01",
  },
  costBasis: null,
  ageThresholdStatus: null,
});

describe("BulkRothBasisForm", () => {
  it("shows two owners with the same name as two groups", () => {
    render(
      <BulkRothBasisForm
        accounts={[entry(7, 1), entry(8, 2)]}
        onSave={() => {}}
        isSaving={false}
        error={null}
      />,
    );
    expect(screen.getAllByText("Alex")).toHaveLength(2);
  });

  it("shows a Roth nobody entered as blank, and Save all doesn't record it as $0", () => {
    const onSave = vi.fn();
    render(
      <BulkRothBasisForm
        accounts={[{ ...entry(7, 1), rothBasisMeta: null }]}
        onSave={onSave}
        isSaving={false}
        error={null}
      />,
    );
    for (const input of screen.getAllByRole("spinbutton"))
      expect(input).toHaveValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Save all" }));
    const [saved] = onSave.mock.calls[0]![0];
    expect(saved).not.toHaveProperty("contributionBasis");
    expect(saved).not.toHaveProperty("conversionBasis");
  });
});
