/** The last step of closing a year: every figure the close records, read-only,
 *  with what is still open or left out named first. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import {
  closingRows,
  CloseYearReview,
} from "@/components/performance/close-year-review";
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
import { TooltipProvider } from "@/components/ui/tooltip";
import { press } from "./pointer";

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
    holdsHistory: false,
    nothingTyped: false,
  };
}

// The page passes them unordered; the review shows its display order.
const rows = [
  annual(2, "HSA", 9000, 12500),
  annual(1, "401k/IRA", 150000, 178000),
];

const account: AccountRow = {
  id: 5,
  institution: "Example Funds",
  accountLabel: "Jordan 401k (Example Funds)",
  label: null,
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
  checks: [],
  estimatedFields: [],
};

const figures = {
  cash: 24000,
  houseValue: 400000,
  otherAssets: 12000,
  mortgageBalance: 180000,
  otherLiabilities: 3500,
  grossIncome: 105000,
};

const show = (over: Partial<Parameters<typeof CloseYearReview>[0]> = {}) =>
  render(
    <CloseYearReview
      year={2026}
      over
      rows={rows}
      accounts={[account]}
      figures={figures}
      warnings={[]}
      isPending={false}
      refusal={null}
      back={null}
      onClose={vi.fn()}
      {...over}
    />,
    { wrapper: TooltipProvider },
  );

describe("CloseYearReview", () => {
  it("shows each category in display order, and the net worth it records, with nothing to edit", () => {
    const { container } = show();
    const headers = screen
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Field", "401(k)/IRA", "HSA"]);
    // 178,050 + 24,000 + 400,000 + 12,000 - 180,000 - 3,500
    expect(
      screen.getByText("Net worth on December 31, 2026").parentElement,
    ).toHaveTextContent("$430,550.00");
    expect(container).toHaveTextContent("Gross income: $105,000.00");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("says an income that isn't known isn't recorded, and never shows it as $0", () => {
    const { container } = show({ figures: { ...figures, grossIncome: null } });
    expect(container).toHaveTextContent("Gross income: not recorded");
  });

  it("before Dec 31, doesn't call the net worth December 31's", () => {
    show({ over: false });
    expect(screen.getByText("Net worth to record for 2026")).toBeTruthy();
    expect(screen.queryByText(/December 31/)).toBeNull();
  });

  it("lists the checks still open, and still closes", () => {
    const { container } = show({
      accounts: [
        {
          ...account,
          checks: [{ kind: "transfers", amount: 50, accepted: false }],
        },
      ],
    });
    expect(container).toHaveTextContent(
      "Before you close 2026: figures to look at",
    );
    expect(container).toHaveTextContent(
      "Moves between tracked accounts are off by $50.00 this year",
    );
    expect(screen.getByRole("button", { name: "Close 2026" })).toBeEnabled();
  });

  it("states, and doesn't warn about, a gain that differs from the row's other figures", () => {
    const { container } = show({
      accounts: [
        {
          ...account,
          checks: [
            {
              kind: "unbalanced",
              amount: 50,
              gain: 200,
              endingOn: "2026-12-12",
              accepted: false,
            },
          ],
          // The review shows each account's gap, whatever explains it.
          gainsBehind: { gainsOn: "2026-10-24", balancesOn: "2026-12-12" },
        },
      ],
    });
    expect(container).not.toHaveTextContent("figures to look at");
    expect(container).toHaveTextContent(
      "Gain entered as $200.00. Balances and money in and out give $250.00.",
    );
  });

  it("names a category whose money no account counts", () => {
    show({ rows: [rows[0]!, { ...rows[1]!, uncountedByAccounts: true }] });
    const header = screen.getByRole("columnheader", { name: /^401\(k\)\/IRA/ });
    press(within(header).getByText(UNCOUNTED_ROW_LABEL), "touch");
    expect(screen.getByRole("tooltip")).toHaveTextContent(UNCOUNTED_ROW_HELP);
  });

  it("names what the figures leave out, and why the server refused", () => {
    show({ warnings: ["Old loan is inactive"], refusal: "No account data." });
    expect(screen.getByText("Old loan is inactive")).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent("No account data.");
    expect(screen.getByRole("button", { name: "Close 2026" })).toBeEnabled();
  });
});

describe("closingRows", () => {
  it("takes the year's account-type rows: no Portfolio, no Retirement rollup, no other year", () => {
    const retirement: RetirementAnnualRow = {
      ...annual(4, "401k/IRA", 0, 0),
      category: PERF_CATEGORY_RETIREMENT,
      lifetimeGains: null,
      lifetimeContributions: null,
      lifetimeMatch: null,
    };
    const lastYear = { ...annual(5, "HSA", 0, 0), year: 2025 };
    const all = [
      ...rows,
      annual(3, PERF_CATEGORY_ALL, 0, 0),
      retirement,
      lastYear,
    ];
    expect(closingRows(all, 2026).map((r) => r.id)).toEqual([1, 2]);
  });
});
