/** A year nobody typed into on Performance: its money in and out, fees, gain and return are dashes,
 *  its balances show, and the cells still open. Invented figures only. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FilteredAccountTable } from "@/components/performance/filtered-account-table";
import { LifetimeSummaryCards } from "@/components/performance/lifetime-summary-cards";
import { YearRow } from "@/components/performance/year-row";
import type { AccountRow, AnnualRow } from "@/components/performance/types";

const figures = {
  year: 2026,
  beginningBalance: 49_000,
  totalContributions: 0,
  yearlyGainLoss: 0,
  endingBalance: 50_000,
  annualReturnPct: null,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
};
const annual = (nothingTyped: boolean): AnnualRow => ({
  ...figures,
  id: 1,
  category: "401k/IRA",
  lifetimeGains: 0,
  lifetimeContributions: 0,
  lifetimeMatch: 0,
  isCurrentYear: true,
  isFinalized: false,
  uncountedByAccounts: false,
  nothingTyped,
});
const account: AccountRow = {
  ...figures,
  id: 7,
  institution: "Example Funds",
  accountLabel: "401k",
  label: null,
  ownerName: null,
  ownerPersonId: null,
  partsOwner: null,
  parentCategory: "Retirement",
  accountType: "401k",
  subType: null,
  isActive: true,
  performanceAccountId: 3,
  displayOrder: 0,
  contributionBasis: null,
  conversionBasis: null,
  latestConversionYear: null,
  checks: [
    {
      kind: "unbalanced",
      amount: 1000,
      gain: 0,
      endingOn: null,
      accepted: false,
    },
  ],
};

function rowsOf(nothingTyped: boolean, canEdit: boolean) {
  const onStartEdit = vi.fn();
  render(
    <TooltipProvider>
      <table>
        <tbody>
          <YearRow
            row={annual(nothingTyped)}
            accounts={[account]}
            isExpanded
            onToggle={() => {}}
            showAccounts
            editingCell={null}
            editValue=""
            onStartEdit={onStartEdit}
            onEditValueChange={() => {}}
            onSaveEdit={() => {}}
            onKeyDown={() => {}}
            masterAccounts={[]}
            showBasis={false}
            showUnrealized={false}
            onlyBasis={false}
            canEdit={canEdit}
          />
        </tbody>
      </table>
    </TooltipProvider>,
  );
  const cells = screen.getAllByRole("row").map((r) =>
    within(r)
      .getAllByRole("cell")
      .slice(1)
      .map((c) => c.textContent),
  );
  return { cells, onStartEdit };
}

const DASHES = ["—", "—", "—", "—", "—", "—"];

describe("a year nobody typed into", () => {
  it.each([true, false])(
    "shows dashes beside its balances, on the category and the account (can edit: %s)",
    (canEdit) => {
      const { cells } = rowsOf(true, canEdit);
      const shown = ["$49,000.00", ...DASHES, "$50,000.00", "—"];
      expect(cells).toEqual([shown, shown]);
      expect(screen.queryByText(/Gain entered as/)).toBeNull();
    },
  );

  it("still opens a dash for typing", () => {
    const { onStartEdit } = rowsOf(true, true);
    const [, accountLine] = screen.getAllByRole("row");
    fireEvent.click(within(accountLine!).getAllByText("—")[0]!);
    expect(onStartEdit).toHaveBeenCalledWith(
      "account",
      7,
      "totalContributions",
      0,
    );
  });

  it("shows $0 once something in the year is typed", () => {
    const { cells } = rowsOf(false, true);
    expect(cells[0]!.slice(1, 7)).toEqual(Array(6).fill("$0.00"));
    expect(screen.getByText(/Gain entered as/)).toBeTruthy();
  });

  it("is a dash in the picked accounts' table and the lifetime tiles", () => {
    render(
      <TooltipProvider>
        <FilteredAccountTable
          rows={[
            {
              year: 2026,
              beginBal: 49_000,
              contribs: 0,
              gainLoss: 0,
              endBal: 50_000,
              employer: 0,
              distributions: 0,
              fees: 0,
              rollovers: 0,
              returnPct: null,
              nothingTyped: true,
            },
          ]}
        />
        <LifetimeSummaryCards
          totals={{
            endingBalance: 50_000,
            gains: null,
            contributions: null,
            match: null,
            fees: null,
          }}
        />
      </TooltipProvider>,
    );
    // Contributions, gain and return in the table; four tiles.
    expect(screen.getAllByText("—")).toHaveLength(7);
    expect(screen.queryByText(/^\$0/)).toBeNull();
  });
});
