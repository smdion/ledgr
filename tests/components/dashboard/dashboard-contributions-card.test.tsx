import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { vi } from "vitest";
import { renderWithApp } from "../../helpers/render-with-app";
import type { Permission } from "@/lib/config/permissions";
import {
  holdMutation,
  queryOptions,
  resetTrpcMock,
  setQuery,
  setQueryState,
  type MockOutput,
} from "../trpc-mock";
import { savingsRateFrom, taxSidesOf } from "../savings-rate-mock";

// Direct smoke test for src/components/dashboard/contributions-card.tsx.
// tests/components/dashboard/dashboard.test.tsx mocks out all dashboard cards at the
// page level, so individual cards (including this one) have zero direct
// coverage. This card is the most complex of the dashboard cards (per-account
// funding bars, joint accounts, ESPP-style discount bars, household totals).
//
// Hook modules (useScenario, usePersistedSetting) are
// mocked directly rather than reaching through tRPC, since they each layer
// their own tRPC calls internally — mocking the hook surface is simpler and
// matches how leaf components consume them.

vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: shownView.mode, isInScenario: false }),
}));
const shownView = vi.hoisted(() => ({ mode: "projected" }));
vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedSetting: (_key: string, defaultValue: unknown) => [
    defaultValue,
    vi.fn(),
  ],
}));

const CONTRIB = "contribution.computeSummary";
const PACE = "investments.computeSavingsThisYear";
/** What contribution.computeSummary answers. */
function contribQueryIs({
  data,
  isLoading,
  error,
}: {
  data: MockOutput<typeof CONTRIB> | undefined;
  isLoading: boolean;
  error: unknown;
}) {
  setQuery(CONTRIB, data);
  setQueryState(CONTRIB, { isLoading, error });
  // The footer's totals: the savings rate reading the server builds from it.
  savingsRateFrom(data);
}
/** What investments.computeSavingsThisYear answers. */
function paceQueryIs({ data }: { data: MockOutput<typeof PACE> | undefined }) {
  setQuery(PACE, data);
}

vi.mock("@/lib/hooks/use-high-income-line", () => ({
  useHighIncomeLine: () => ({
    threshold: 200_000,
    basis: "MFJ",
    defaultThreshold: 200_000,
    setSaved: vi.fn(),
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

import { ContributionsCard } from "@/components/dashboard/contributions-card";

const view = (
  employeeContrib: number,
  employerMatch: number,
  limit: number,
) => ({
  employeeContrib,
  employerMatch,
  totalContrib: employeeContrib + employerMatch,
  fundingPct: limit > 0 ? employeeContrib / limit : 0,
  fundingMissing: limit > 0 ? Math.max(0, limit - employeeContrib) : 0,
  pctOfSalaryToMax: 5,
});

/** Money so far that is all in Performance, short of the limit. */
const recorded = {
  soFar: { isEstimated: false, notRecorded: "none" },
  isMaxedOut: false,
} as const;

const acct401k = {
  ...recorded,
  performanceAccountIds: [1],
  accountType: "401(k)",
  categoryKey: "401k",
  parentCategory: "Retirement",
  limit: 23500,
  employeeContrib: 10000,
  employerMatch: 3000,
  totalContrib: 13000,
  views: {
    projected: view(10000, 3000, 23500),
    ytd: view(10000, 3000, 23500),
    blended: view(10000, 3000, 23500),
  },
  currentPctOfSalary: 10,
  taxSides: taxSidesOf({ preTax: 10000 }),
  bonusContrib: 0,
  isJoint: false,
  hasDiscountBar: false,
  employerMatchLabel: "Match",
};

const acctEspp = {
  ...recorded,
  accountType: "ESPP",
  performanceAccountIds: [],
  categoryKey: "espp",
  parentCategory: "Portfolio",
  limit: 0,
  employeeContrib: 5000,
  employerMatch: 750,
  totalContrib: 5750,
  views: {
    projected: view(5000, 750, 0),
    ytd: view(5000, 750, 0),
    blended: view(5000, 750, 0),
  },
  currentPctOfSalary: null,
  taxSides: taxSidesOf({ afterTax: 5000 }),
  bonusContrib: 0,
  isJoint: false,
  hasDiscountBar: true,
  employerMatchLabel: "Discount",
};

const totalsViews = {
  projected: {
    retirementWithoutMatch: 10000,
    retirementWithMatch: 13000,
    portfolioWithoutMatch: 5000,
    portfolioWithMatch: 5750,
    totalWithoutMatch: 15000,
    totalWithMatch: 18750,
  },
  ytd: {
    retirementWithoutMatch: 10000,
    retirementWithMatch: 13000,
    portfolioWithoutMatch: 5000,
    portfolioWithMatch: 5750,
    totalWithoutMatch: 15000,
    totalWithMatch: 18750,
  },
  blended: {
    retirementWithoutMatch: 10000,
    retirementWithMatch: 13000,
    portfolioWithoutMatch: 5000,
    portfolioWithMatch: 5750,
    totalWithoutMatch: 15000,
    totalWithMatch: 18750,
  },
};

const mockData = {
  people: [
    {
      person: { id: 1, name: "Alice" },
      checksThisYear: 26,
      accountTypes: [acct401k, acctEspp],
      totals: { views: totalsViews },
    },
  ],
  jointAccountTypes: [],
  jointTotals: { totalWithoutMatch: 0, totalWithMatch: 0 },
};

beforeEach(() => {
  resetTrpcMock();
  // Reached via useEffectiveSalaryProfileId → useActiveSalaryProfile, and
  // useEffectiveContributionProfileId → useActiveContributionProfile. An empty list
  // is the "nothing to resolve" case: the hook leaves the active id alone
  // rather than re-pointing it.
  setQuery("salaryProfile.list", []);
  setQuery("contributionProfile.list", []);
  holdMutation("salaryProfile.setActive");
  holdMutation("contributionProfile.setActive");
  contribQueryIs({ data: undefined, isLoading: true, error: null });
});

describe("ContributionsCard smoke", () => {
  it("renders a loading card while the query is pending", () => {
    contribQueryIs({ data: undefined, isLoading: true, error: null });
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    expect(screen.getByText("Contributions")).toBeInTheDocument();
  });

  it("renders an error card when the query fails", () => {
    contribQueryIs({
      data: undefined,
      isLoading: false,
      error: new Error("x"),
    });
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    expect(
      screen.getByText("Couldn't load Contributions. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("renders per-person account types with funding bars and household totals", () => {
    contribQueryIs({ data: mockData, isLoading: false, error: null });
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("401(k)")).toBeInTheDocument();
    expect(screen.getByText("ESPP")).toBeInTheDocument();
    // Funding pct line for the limited (401k) account
    expect(screen.getByText(/of \$23,500\.00/)).toBeInTheDocument();
    // ESPP has no IRS limit — discount bar branch: 750 off shares worth 5,750
    expect(screen.getByText(/\+13% Discount/)).toBeInTheDocument();
  });

  it("shows whether money is going in as set up, and what's saved so far", () => {
    contribQueryIs({ data: mockData, isLoading: false, error: null });
    paceQueryIs({
      data: {
        accounts: [{ performanceAccountId: 1, status: "on_pace" }],
        total: { saved: 9500, estimated: 500, status: "on_pace" },
      },
    });
    renderWithApp(<ContributionsCard />, {
      role: "viewer",
      permissions: ["portfolio"],
    });
    expect(screen.getAllByText("On pace").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Saved so far this year/)).toHaveTextContent(
      "Saved so far this year $9,500.00 ($500.00 estimated)",
    );
    paceQueryIs({ data: undefined });
  });

  const paceCases: [Permission[], boolean][] = [
    [[], false],
    [["portfolio"], true],
  ];
  it.each(paceCases)(
    "asks for what's saved so far only with the Portfolio permission (%j)",
    (permissions, asks) => {
      contribQueryIs({ data: mockData, isLoading: false, error: null });
      // A query that is switched off stays "pending": the card doesn't wait.
      if (!asks) setQueryState(PACE, { isPending: true });
      renderWithApp(<ContributionsCard />, { role: "viewer", permissions });
      const sent = queryOptions(PACE).map(
        (o) => (o as { enabled?: boolean }).enabled !== false,
      );
      expect(sent.length).toBeGreaterThan(0);
      expect(sent.every((s) => s === asks)).toBe(true);
      expect(screen.getByText("401(k)")).toBeInTheDocument();
      expect(screen.queryByText(/Saved so far this year/)).toBeNull();
    },
  );

  it("renders joint accounts in their own section when present", () => {
    contribQueryIs({
      data: {
        ...mockData,
        jointAccountTypes: [
          {
            ...acct401k,
            accountType: "Joint Brokerage",
            categoryKey: "brokerage",
            isJoint: true,
            limit: 0,
            hasDiscountBar: false,
          },
        ],
        jointTotals: { totalWithoutMatch: 10000, totalWithMatch: 13000 },
      },
      isLoading: false,
      error: null,
    });
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    expect(screen.getByText("Joint")).toBeInTheDocument();
    expect(screen.getByText("Joint Brokerage")).toBeInTheDocument();
  });

  it("shows a joint account's employer money so far in Year to date, not its planned year", () => {
    const joint = {
      ...acct401k,
      groupKey: "shared",
      accountType: "Joint Brokerage",
      categoryKey: "brokerage",
      isJoint: true,
      limit: 0,
      employeeContrib: 6000,
      employerMatch: 600,
      employerMatchLabel: "Joint Match",
      views: { ...acct401k.views, ytd: view(2400, 150, 0) },
    };
    contribQueryIs({
      data: { ...mockData, jointAccountTypes: [joint] },
      isLoading: false,
      error: null,
    });
    shownView.mode = "ytd";
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    shownView.mode = "projected";
    expect(screen.getByText(/Joint Match$/)).toHaveTextContent(
      "+$150.00 Joint Match",
    );
    expect(screen.getByTitle("You: $2,400.00")).toBeInTheDocument();
  });

  it("shows Maxed out in Year to date only when the card says so", () => {
    shownView.mode = "ytd";
    for (const isMaxedOut of [true, false]) {
      const [person] = mockData.people;
      const accountTypes = [{ ...acct401k, isMaxedOut }];
      const people = [{ ...person!, accountTypes }];
      contribQueryIs({
        data: { ...mockData, people },
        isLoading: false,
        error: null,
      });
      const { unmount } = renderWithApp(<ContributionsCard />, {
        role: "viewer",
      });
      expect(screen.queryAllByText(/Maxed out/i)).toHaveLength(
        isMaxedOut ? 1 : 0,
      );
      unmount();
    }
    shownView.mode = "projected";
  });

  it.each([
    { mode: "projected", lines: ["Traditional: $6,000.00", "Roth: $4,000.00"] },
    { mode: "blended", lines: ["Traditional: $5,500.00", "Roth: $1,500.00"] },
    // All of the money so far is pre-tax: one side, so no split.
    { mode: "ytd", lines: [] },
  ])("splits a card by the tax side of its $mode money", ({ mode, lines }) => {
    const mixed = {
      ...acct401k,
      views: {
        projected: view(10000, 0, 23500),
        blended: view(7000, 0, 23500),
        ytd: view(2400, 0, 23500),
      },
      taxSides: {
        projected: taxSidesOf({ preTax: 6000, taxFree: 4000 }).projected,
        blended: taxSidesOf({ preTax: 5500, taxFree: 1500 }).blended,
        ytd: taxSidesOf({ preTax: 2400 }).ytd,
      },
    };
    contribQueryIs({
      data: {
        ...mockData,
        people: [{ ...mockData.people[0]!, accountTypes: [mixed] }],
      },
      isLoading: false,
      error: null,
    });
    shownView.mode = mode;
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    shownView.mode = "projected";
    const shown = screen.queryAllByText(/^(Traditional|Roth): \$/);
    expect(shown.map((line) => line.textContent)).toEqual(lines);
  });

  it("a $0 HSA limit, on Medicare all year, is a limit and says why", () => {
    const note = "With Medicare from June 2026, this limit is lower.";
    const hsa = {
      ...acct401k,
      accountType: "HSA",
      categoryKey: "hsa",
      limit: 0,
      medicareNote: note,
      views: { ...acct401k.views, projected: view(5000, 0, 0) },
    };
    contribQueryIs({
      data: {
        ...mockData,
        people: [{ ...mockData.people[0], accountTypes: [hsa] }],
      },
      isLoading: false,
      error: null,
    });
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    expect(screen.getByText(/of \$0\.00/)).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByText(/No IRS limit/)).toBeNull();
  });

  it("shows the 'Over' badge when funding exceeds the over-limit threshold", () => {
    const overAccount = {
      ...acct401k,
      views: {
        ...acct401k.views,
        projected: view(24000, 3000, 23500),
      },
    };
    contribQueryIs({
      data: {
        ...mockData,
        people: [{ ...mockData.people[0], accountTypes: [overAccount] }],
      },
      isLoading: false,
      error: null,
    });
    renderWithApp(<ContributionsCard />, { role: "viewer" });
    expect(screen.getByText("Over")).toBeInTheDocument();
  });
});
