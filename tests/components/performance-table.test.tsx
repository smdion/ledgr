import { describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { PerformanceTable } from "@/components/performance/performance-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import {
  PERF_CATEGORY_DEFAULT,
  PERF_CATEGORY_HSA,
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
  HISTORY_ROW_HELP,
  HISTORY_ROW_LABEL,
  UNCOUNTED_ROW_HELP,
  UNCOUNTED_ROW_LABEL,
} from "@/lib/config/display-labels";
import type {
  AnnualRow,
  AccountRow,
  MasterAccount,
} from "@/components/performance/types";
import { press } from "./pointer";

// HelpTip renders a Radix Tooltip, which requires a TooltipProvider ancestor
// that PerformanceTable does not supply on its own (it's normally mounted
// under the page's provider tree). Stub it out like other smoke tests do.
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

// Smoke test for PerformanceTable — the main read/edit table on the
// Performance page. Purely props-driven (no trpc calls of its own), so it
// renders directly against fabricated AnnualRow/AccountRow data.

const annualRows: AnnualRow[] = [
  {
    id: 1,
    year: 2025,
    category: PERF_CATEGORY_RETIREMENT,
    beginningBalance: 100000,
    totalContributions: 10000,
    yearlyGainLoss: 8000,
    endingBalance: 118000,
    annualReturnPct: 0.08,
    employerContributions: 3000,
    distributions: 0,
    fees: 50,
    rollovers: 0,
    // A Retirement rollup row has no lifetime of its own.
    lifetimeGains: null,
    lifetimeContributions: null,
    lifetimeMatch: null,
    isCurrentYear: true,
    isFinalized: false,
    uncountedByAccounts: false,
    holdsHistory: false,
    nothingTyped: false,
  },
];

const accountRows: AccountRow[] = [
  {
    id: 11,
    institution: "Fidelity",
    accountLabel: "401(k)",
    label: null,
    ownerName: "Alice",
    ownerPersonId: 1,
    partsOwner: null,
    beginningBalance: 100000,
    totalContributions: 10000,
    yearlyGainLoss: 8000,
    endingBalance: 118000,
    annualReturnPct: 0.08,
    employerContributions: 3000,
    fees: 50,
    distributions: 0,
    rollovers: 0,
    parentCategory: "Retirement",
    accountType: "401k",
    subType: null,
    isActive: true,
    performanceAccountId: 101,
    displayOrder: 0,
    year: 2025,
    contributionBasis: null,
    conversionBasis: null,
  },
];

const masterAccounts: MasterAccount[] = [
  {
    id: 101,
    institution: "Fidelity",
    accountLabel: "401(k)",
    label: null,
    ownerPersonId: 1,
    partsOwner: null,
    parentCategory: "Retirement",
    accountType: "401k",
    isActive: true,
    displayOrder: 0,
  },
];

function renderTable(
  overrides: Partial<React.ComponentProps<typeof PerformanceTable>> = {},
) {
  const onToggleYear = vi.fn();
  const props: React.ComponentProps<typeof PerformanceTable> = {
    filtered: annualRows,
    accountRows,
    masterAccounts,
    activeCategory: PERF_CATEGORY_RETIREMENT,
    expandedYears: new Set<number>(),
    onToggleYear,
    editingCell: null,
    editValue: "",
    showBasis: false,
    showUnrealized: false,
    onlyBasis: false,
    onStartEdit: vi.fn(),
    onEditValueChange: vi.fn(),
    onSaveEdit: vi.fn(),
    onKeyDown: vi.fn(),
    canEdit: true,
    ...overrides,
  };
  render(
    <TooltipProvider>
      <PerformanceTable {...props} />
    </TooltipProvider>,
  );
  return { onToggleYear };
}

describe("PerformanceTable", () => {
  it("renders without crashing and shows the year row", () => {
    renderTable();
    expect(screen.getByText("2025")).toBeInTheDocument();
    expect(screen.getByText("In Progress")).toBeInTheDocument();
    // Column headers
    expect(screen.getByText("Beginning")).toBeInTheDocument();
    expect(screen.getByText("Gain/Loss")).toBeInTheDocument();
  });

  it("does not render account rows until the year is expanded", () => {
    renderTable();
    expect(screen.queryByText("401(k)")).toBeNull();
  });

  it("expands to show account rows when expandedYears includes the year", () => {
    renderTable({ expandedYears: new Set([2025]) });
    expect(screen.getByText("401(k)")).toBeInTheDocument();
  });

  const withDifference = (
    amount: number,
    accepted: boolean,
    gainsBehind: AccountRow["gainsBehind"] = null,
  ) => ({
    expandedYears: new Set([2025]),
    accountRows: [
      {
        ...accountRows[0]!,
        checks: [
          {
            kind: "unbalanced" as const,
            amount,
            gain: 8000,
            endingOn: null,
            accepted,
          },
        ],
        gainsBehind,
      },
    ],
  });

  it.each([
    [250, "$8,250.00"],
    [-250, "$7,750.00"],
  ])(
    "states the gain entered and what the balances give (%d apart) on a quiet line, with no warning",
    (amount, gives) => {
      renderTable(withDifference(amount, false));
      expect(
        screen.getByText(
          `Gain entered as $8,000.00. Balances and money in and out give ${gives}.`,
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/^Gains as of/)).toBeNull();
      expect(screen.queryByText(/to check/)).toBeNull();
      expect(screen.queryByText(/⚠/)).toBeNull();
    },
  );

  it("masks both amounts in privacy mode", () => {
    setPrivacyMode(true);
    try {
      renderTable(withDifference(250, false));
      expect(screen.getByText(/^Gain entered as/).textContent).not.toMatch(
        /\d/,
      );
    } finally {
      setPrivacyMode(false);
    }
  });

  it("drops the line once the difference is accepted", () => {
    renderTable(withDifference(250, true));
    expect(screen.queryByText(/^Gain entered as/)).toBeNull();
  });

  it("says the two days once under the year, not on the account, when they explain it", () => {
    const behind = { gainsOn: "2025-10-24", balancesOn: "2025-12-12" };
    renderTable(withDifference(250, false, behind));
    expect(screen.getByRole("row", { name: /^2025/ })).toHaveTextContent(
      "Gains as of Oct 24 · balances as of Dec 12",
    );
    expect(screen.queryByText(/^Gain entered as/)).toBeNull();
  });

  it("leaves both lines out when only the basis columns show", () => {
    const behind = { gainsOn: "2025-10-24", balancesOn: "2025-12-12" };
    renderTable({ ...withDifference(250, false, behind), onlyBasis: true });
    expect(screen.queryByText(/^Gains as of/)).toBeNull();
    expect(screen.queryByText(/^Gain entered as/)).toBeNull();
  });

  it("calls onToggleYear when the year row is clicked", () => {
    const { onToggleYear } = renderTable();
    fireEvent.click(screen.getByText("2025"));
    expect(onToggleYear).toHaveBeenCalledWith(2025);
  });

  const categoryRow: AnnualRow = {
    ...annualRows[0]!,
    category: PERF_CATEGORY_DEFAULT,
    lifetimeGains: 0,
    lifetimeContributions: 0,
    lifetimeMatch: 0,
  };
  const editCases: [string, AnnualRow, boolean][] = [
    ["an account category's stored row", { ...categoryRow, id: 1 }, true],
    [
      "an account category's row built on read",
      { ...categoryRow, id: -1 },
      false,
    ],
    ["a Retirement rollup row", { ...annualRows[0]!, id: -1 }, false],
    [
      "a stored Portfolio rollup row",
      { ...categoryRow, category: PERF_CATEGORY_ALL, id: 2 },
      false,
    ],
  ];
  it.each(editCases)(
    "edits the year's figures only on %s",
    (_, row, editable) => {
      renderTable({ filtered: [row] });
      expect(
        screen.queryByRole("button", { name: "$10,000.00" }) !== null,
      ).toBe(editable);
      expect(screen.getByText("$10,000.00")).toBeInTheDocument();
    },
  );

  it("names a category row holding money no account counts", () => {
    const hsa: AnnualRow = {
      ...annualRows[0]!,
      category: PERF_CATEGORY_HSA,
      lifetimeGains: 0,
      lifetimeContributions: 0,
      lifetimeMatch: 0,
      uncountedByAccounts: true,
    };
    const { onToggleYear } = renderTable({
      filtered: [hsa],
      activeCategory: PERF_CATEGORY_HSA,
    });
    press(screen.getByText(UNCOUNTED_ROW_LABEL), "touch");
    expect(screen.getByRole("tooltip")).toHaveTextContent(UNCOUNTED_ROW_HELP);
    // The tap reads the badge; it doesn't open the year.
    expect(onToggleYear).not.toHaveBeenCalled();
  });

  it("names no row whose money its accounts count", () => {
    renderTable();
    expect(screen.queryByText(UNCOUNTED_ROW_LABEL)).toBeNull();
    expect(screen.queryByText(HISTORY_ROW_LABEL)).toBeNull();
  });

  it("names a row that counts recorded history, and one that holds only that history once", () => {
    const [row] = annualRows;
    renderTable({ filtered: [{ ...row!, holdsHistory: true }] });
    expect(screen.getByText(HISTORY_ROW_LABEL)).toHaveAttribute(
      "title",
      HISTORY_ROW_HELP,
    );
    cleanup();
    renderTable({
      filtered: [{ ...row!, holdsHistory: true, uncountedByAccounts: true }],
    });
    expect(screen.getByText(UNCOUNTED_ROW_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(HISTORY_ROW_LABEL)).toBeNull();
  });

  it("shows a brokerage's cost basis and unrealized gain as a dash until one is entered", () => {
    const brokerage: AccountRow = {
      ...accountRows[0]!,
      id: 12,
      accountType: "brokerage",
      performanceAccountId: 102,
      endingBalance: 5000,
    };
    // The first account's basis, then a second account's where there is one.
    const cells = (...costBases: string[]) => {
      const { container, unmount } = render(
        <TooltipProvider>
          <PerformanceTable
            filtered={annualRows}
            accountRows={costBases.map((_, i) => ({
              ...brokerage,
              id: brokerage.id + i,
              performanceAccountId: 102 + i,
            }))}
            masterAccounts={costBases.map((costBasis, i) => ({
              ...masterAccounts[0]!,
              id: 102 + i,
              accountType: "brokerage",
              costBasis,
            }))}
            activeCategory={PERF_CATEGORY_RETIREMENT}
            expandedYears={new Set([2025])}
            onToggleYear={vi.fn()}
            editingCell={null}
            editValue=""
            showBasis
            showUnrealized
            onlyBasis
            onStartEdit={vi.fn()}
            onEditValueChange={vi.fn()}
            onSaveEdit={vi.fn()}
            onKeyDown={vi.fn()}
            canEdit={false}
          />
        </TooltipProvider>,
      );
      const text = container.textContent;
      unmount();
      return text;
    };
    expect(cells("0.00")).not.toContain("$0.00");
    expect(cells("0.00")).not.toContain("$5,000.00");
    // The year's line and the account's own: 4,000 paid, 1,000 gained.
    expect(cells("4000").match(/\$4,000\.00/g)).toHaveLength(2);
    expect(cells("4000").match(/\$1,000\.00/g)).toHaveLength(2);
    // A second account with no basis adds none of its 5,000 to the year's gain.
    expect(cells("4000", "0.00")).not.toContain("$6,000.00");
    expect(cells("4000", "0.00").match(/\$1,000\.00/g)).toHaveLength(2);
  });

  it("leaves a Roth basis nobody recorded out of the year's total", () => {
    const holder = {
      ownerPersonId: 1,
      ownerName: "Alice",
      contributionBasis: 0,
      conversionBasis: 0,
      recorded: false,
    };
    const roth: AccountRow = {
      ...accountRows[0]!,
      accountType: "ira",
      contributionBasis: 0,
      conversionBasis: 0,
      basisByOwner: [holder],
    };
    renderTable({ accountRows: [roth], showBasis: true, onlyBasis: true });
    expect(screen.queryByText("$0.00")).toBeNull();
  });

  it("omits Cost Basis / Unrealized columns outside the Brokerage category", () => {
    renderTable();
    expect(screen.queryByText("Cost Basis")).toBeNull();
    expect(screen.queryByText("Unrealized")).toBeNull();
  });
});
