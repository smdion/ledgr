/**
 * Smoke test for the Finalize-year dialog (v0.10.4 commit 5b, before 7
 * moves it onto Modal): each category's figures render in display order,
 * open checks are listed before locking, and the figures are read-only.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import { resetTrpcMock, setQuery, setQueryState } from "./trpc-mock";
import { closingRows } from "@/components/performance/close-year-review";
import { FinalizeYearModal } from "@/components/performance/finalize-year-modal";
import {
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
  UNCOUNTED_ROW_HELP,
  UNCOUNTED_ROW_LABEL,
} from "@/lib/config/display-labels";
import type {
  AccountRow,
  CategoryAnnualRow,
  RetirementAnnualRow,
} from "@/components/performance/types";

function annual(
  id: number,
  category: CategoryAnnualRow["category"],
  beginning: number,
  ending: number,
): CategoryAnnualRow {
  return {
    id,
    year: 2026,
    category,
    beginningBalance: beginning,
    totalContributions: 12000,
    yearlyGainLoss: ending - beginning - 12000,
    endingBalance: ending,
    annualReturnPct: 0.08,
    employerContributions: 3000,
    distributions: 0,
    fees: 25,
    rollovers: 0,
    lifetimeGains: 40000,
    lifetimeContributions: 90000,
    lifetimeMatch: 15000,
    isCurrentYear: true,
    isFinalized: false,
    uncountedByAccounts: false,
  };
}

const rows = [
  annual(1, "401k/IRA", 150000, 178000),
  annual(2, "HSA", 9000, 12500),
];

const flagged: AccountRow = {
  id: 5,
  institution: "Example Funds",
  accountLabel: "Jordan 401k (Example Funds)",
  ownerName: "Jordan",
  ownerPersonId: 1,
  partsOwner: null,
  beginningBalance: 150000,
  totalContributions: 12000,
  yearlyGainLoss: 16000,
  endingBalance: 178050,
  annualReturnPct: 0.1,
  employerContributions: 3000,
  fees: 25,
  distributions: 0,
  rollovers: 0,
  parentCategory: "Retirement",
  accountType: "401k",
  subType: null,
  isActive: true,
  performanceAccountId: 3,
  displayOrder: 1,
  year: 2026,
  contributionBasis: null,
  conversionBasis: null,
  latestConversionYear: null,
  checks: [{ kind: "transfers", amount: 50, accepted: false }],
  estimatedFields: [],
};

describe("FinalizeYearModal", () => {
  it("shows each category's figures and the checks still open", () => {
    render(
      <FinalizeYearModal
        year={2026}
        rows={rows}
        accounts={[flagged]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isPending={false}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Finalize 2026" });
    const headers = within(dialog)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Field", "401k/IRA", "HSA"]);
    expect(within(dialog).getByText("$178,000.00")).toBeTruthy();
    expect(dialog).toHaveTextContent("Before you lock 2026");
    expect(dialog).toHaveTextContent(
      "Moves between tracked accounts are off by $50.00 this year",
    );
    expect(
      within(dialog).getByRole("button", { name: "Finalize 2026 anyway" }),
    ).toBeTruthy();
  });

  it("states, and doesn't warn about, a gain that differs from the row's other figures", () => {
    render(
      <FinalizeYearModal
        year={2026}
        rows={rows}
        accounts={[
          {
            ...flagged,
            checks: [{ kind: "unbalanced", amount: 50, accepted: false }],
          },
        ]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isPending={false}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Finalize 2026" });
    expect(dialog).not.toHaveTextContent("Before you lock 2026");
    expect(dialog).toHaveTextContent(
      "The gain is $50.00 less than the other figures give",
    );
    expect(
      within(dialog).getByRole("button", { name: "Finalize 2026" }),
    ).toBeTruthy();
  });

  it("shows why the server refused, inside the review, with the button ready for another try", () => {
    const refusal = "2026's gross income would leave out pay: Sam.";
    render(
      <FinalizeYearModal
        year={2026}
        rows={rows}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isPending={false}
        refusal={refusal}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Finalize 2026" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(refusal);
    expect(
      within(dialog).getByRole("button", { name: "Finalize 2026" }),
    ).toBeEnabled();
  });

  it("names a category whose money no account counts, before it is locked in", () => {
    render(
      <FinalizeYearModal
        year={2026}
        rows={[{ ...rows[0]!, uncountedByAccounts: true }, rows[1]!]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isPending={false}
      />,
    );
    const header = screen.getByRole("columnheader", { name: /^401k\/IRA/ });
    expect(within(header).getByText(UNCOUNTED_ROW_LABEL)).toHaveAttribute(
      "title",
      UNCOUNTED_ROW_HELP,
    );
    expect(screen.getAllByText(UNCOUNTED_ROW_LABEL)).toHaveLength(1);
  });

  describe("a loan the year's net worth leaves out", () => {
    afterEach(() => resetTrpcMock());
    const show = () =>
      render(
        <FinalizeYearModal
          year={2026}
          rows={rows}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
          isPending={false}
        />,
      );

    const oldLoan = {
      loanNotes: ["Old loan is inactive"],
      missing: { cashAccounts: 0, creditCards: 0 },
    };

    it("is named before the year is locked in", () => {
      setQuery("performance.getYearCloseFigures", oldLoan);
      show();
      expect(screen.getByText("Old loan is inactive")).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Finalize 2026 anyway" }),
      ).toBeEnabled();
    });

    it("holds the button until the check is done, and says when it failed", () => {
      setQueryState("performance.getYearCloseFigures", { isLoading: true });
      const { unmount } = show();
      expect(
        screen.getByRole("button", { name: "Finalize 2026" }),
      ).toBeDisabled();
      unmount();
      setQueryState("performance.getYearCloseFigures", {
        isLoading: false,
        isError: true,
      });
      show();
      expect(
        screen.getByText("Couldn't check for loans that net worth leaves out."),
      ).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Finalize 2026" }),
      ).toBeEnabled();
    });

    it("keeps naming a loan it knew when a later check fails", () => {
      setQuery("performance.getYearCloseFigures", oldLoan);
      setQueryState("performance.getYearCloseFigures", {
        isLoading: false,
        isError: true,
      });
      show();
      expect(screen.getByText("Old loan is inactive")).toBeTruthy();
      expect(
        screen.getByText("Couldn't check for loans that net worth leaves out."),
      ).toBeTruthy();
    });
  });

  it("names how many linked accounts the figures leave out, and still confirms", () => {
    setQuery("performance.getYearCloseFigures", {
      loanNotes: [],
      missing: { cashAccounts: 2, creditCards: 1 },
    });
    const onConfirm = vi.fn();
    render(
      <FinalizeYearModal
        year={2026}
        rows={rows}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        isPending={false}
      />,
    );
    expect(
      screen.getByText(/^2 linked cash accounts aren't in your budget app's/),
    ).toBeTruthy();
    expect(
      screen.getByText(/^1 linked credit card isn't in your budget app's/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finalize 2026" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    resetTrpcMock();
  });

  it("shows each category's total, with nothing to edit", () => {
    const onConfirm = vi.fn();
    render(
      <FinalizeYearModal
        year={2026}
        rows={rows}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        isPending={false}
      />,
    );
    expect(screen.getByText("$12,500.00")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "$12,500.00" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("closingRows", () => {
  it("takes the year's account-type rows in display order: no Portfolio, no Retirement rollup, no other year", () => {
    const retirement: RetirementAnnualRow = {
      ...annual(4, "401k/IRA", 0, 0),
      category: PERF_CATEGORY_RETIREMENT,
      lifetimeGains: null,
      lifetimeContributions: null,
      lifetimeMatch: null,
    };
    const lastYear = { ...annual(5, "HSA", 0, 0), year: 2025 };
    const all = [
      rows[1]!,
      rows[0]!,
      annual(3, PERF_CATEGORY_ALL, 0, 0),
      retirement,
      lastYear,
    ];
    expect(closingRows(all, 2026).map((r) => r.id)).toEqual([1, 2]);
  });
});
