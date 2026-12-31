import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import { renderWithApp } from "../helpers/render-with-app";
import { ContributionSnapshot } from "@/components/contributions/contribution-snapshot";
import {
  holdMutation,
  resetTrpcMock,
  setQuery,
  setQueryState,
  type MockOutput,
} from "./trpc-mock";
import { savingsRateFrom, taxSidesOf } from "./savings-rate-mock";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedSetting: () => [null, vi.fn()],
}));
const VIEWER = { role: "viewer" } as const;

vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: shownView.mode }),
}));
const shownView = vi.hoisted(() => ({ mode: "projected" }));

vi.mock("@/lib/utils/colors", () => ({
  accountColor: () => "bg-blue-500",
  accountMatchColor: () => "bg-blue-200",
  accountBorderColor: () => "border-blue-300",
  accountTextColor: () => "text-blue-600",
}));

vi.mock("@/lib/hooks/use-high-income-line", () => ({
  useHighIncomeLine: () => ({
    threshold: 200_000,
    basis: "MFJ",
    defaultThreshold: 200_000,
    setSaved: vi.fn(),
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const SUMMARY = "contribution.computeSummary";
/** The summary answers with `data` (a partial fixture, loosely typed), and the savings
 *  rate reading with what the server builds from it. */
const summary = (data: unknown) => {
  setQuery(SUMMARY, data as MockOutput<typeof SUMMARY>);
  savingsRateFrom(data);
};

const basePerson = { id: 1, name: "Alice" };

function makeAccountType(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    accountType: "401k",
    categoryKey: "401k",
    soFar: { isEstimated: false, notRecorded: "none" },
    overBy: 0,
    capMessages: [],
    parentCategory: "Retirement",
    hasDiscountBar: false,
    employerMatchLabel: "match",
    isJoint: false,
    limit: 23000,
    currentPctOfSalary: 10,
    bonusContrib: 0,
    employeeContrib: 5000,
    employerMatch: 1000,
    totalContrib: 6000,
    taxSides: taxSidesOf({ preTax: 5000 }),
    views: {
      projected: {
        employeeContrib: 5000,
        employerMatch: 1000,
        totalContrib: 6000,
        fundingPct: 0.25,
        fundingMissing: 0,
        pctOfSalaryToMax: 40,
      },
    },
    ...overrides,
  };
}

function makeData(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    people: [
      {
        person: basePerson,
        checksThisYear: 26,
        accountTypes: [makeAccountType()],
        totals: {
          views: {
            projected: {
              retirementWithoutMatch: 5000,
              retirementWithMatch: 6000,
              portfolioWithoutMatch: 0,
              portfolioWithMatch: 0,
              totalWithoutMatch: 5000,
              totalWithMatch: 6000,
            },
          },
        },
      },
    ],
    jointAccountTypes: [],
    jointTotals: { totalWithoutMatch: 0, totalWithMatch: 0 },
    limits: {},
    ...overrides,
  };
}

describe("ContributionSnapshot", () => {
  beforeEach(() => {
    resetTrpcMock();
    shownView.mode = "projected";
    // Reached via useEffectiveSalaryProfileId → useActiveSalaryProfile.
    // An empty list is the "nothing to resolve" case: the hook leaves the
    // active id alone rather than re-pointing it.
    setQuery("salaryProfile.list", []);
    holdMutation("salaryProfile.setActive");
  });

  it("renders nothing while loading", () => {
    setQueryState(SUMMARY, { isLoading: true });
    const { container } = renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("renders the failure and Retry on query error", () => {
    setQueryState(SUMMARY, { error: new Error("boom") });
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(
      screen.getByText("Couldn't load the contribution snapshot. Try again."),
    ).toBeInTheDocument();
  });

  it("renders nothing when there is no people data", () => {
    summary({ people: [], jointAccountTypes: [] });
    const { container } = renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(container.firstChild).toBeNull();
  });

  it("renders the household snapshot heading with seeded data", () => {
    summary(makeData());
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(
      screen.getByText("Household Contribution Snapshot"),
    ).toBeInTheDocument();
  });

  it("renders per-person account type card with employee contribution", () => {
    summary(makeData());
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.getByText("401k")).toBeInTheDocument();
    expect(screen.getAllByText("$5,000.00").length).toBeGreaterThan(0);
  });

  it("shows Over limit and what to fix from the cap pass", () => {
    const msg = "$11,500 over the IRS limit — set it to at most 20.41% of pay.";
    summary(
      makeData({
        people: [
          {
            ...makeData().people[0]!,
            accountTypes: [
              makeAccountType({ overBy: 11500, capMessages: [msg] }),
            ],
          },
        ],
      }),
    );
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.getByText("Over limit")).toBeInTheDocument();
    expect(screen.getByText(msg)).toBeInTheDocument();
    cleanup();
    setPrivacyMode(true);
    try {
      renderWithApp(<ContributionSnapshot />, VIEWER);
      expect(
        screen.getByText(
          /over the IRS limit — set it to at most 20.41% of pay/,
        ),
      ).not.toHaveTextContent("11,500");
    } finally {
      setPrivacyMode(false);
    }
  });

  it("names Family beside an HSA whose limit is sized at Family, a catch-up included", () => {
    // Made-up figures: a $8,750 family limit plus a $1,000 catch-up.
    const hsa = (limitCoverage: string) =>
      makeData({
        people: [
          {
            ...makeData().people[0]!,
            accountTypes: [
              makeAccountType({
                accountType: "HSA",
                categoryKey: "hsa",
                groupKey: "hsa",
                limit: 9750,
                limitCoverage,
              }),
            ],
          },
        ],
        limits: { hsa_family_limit: 8750 },
      });
    summary(hsa("family"));
    const { unmount } = renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.getByText("(Family)")).toBeInTheDocument();
    unmount();
    summary(hsa("self_only"));
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.queryByText("(Family)")).not.toBeInTheDocument();
  });

  it("renders household totals section", () => {
    summary(makeData());
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.getByText("Retirement")).toBeInTheDocument();
    expect(screen.getByText("Brokerage")).toBeInTheDocument();
    expect(screen.getByText("Total Investments")).toBeInTheDocument();
  });

  it.each([
    { mode: "projected", shown: "$2,000.00/yr" },
    { mode: "blended", shown: "$1,800.00/yr" },
    // A year-to-date amount isn't a rate.
    { mode: "ytd", shown: "$300.00" },
  ])("shows a joint account's money in the $mode view", ({ mode, shown }) => {
    const amounts = { projected: 2000, blended: 1800, ytd: 300 };
    const views = Object.fromEntries(
      Object.entries(amounts).map(([view, employeeContrib]) => [
        view,
        { employeeContrib, employerMatch: 0, totalContrib: employeeContrib },
      ]),
    );
    const none = {
      retirementWithoutMatch: 0,
      retirementWithMatch: 0,
      portfolioWithoutMatch: 0,
      portfolioWithMatch: 0,
      totalWithoutMatch: 0,
      totalWithMatch: 0,
      compensation: 0,
    };
    shownView.mode = mode;
    summary(
      makeData({
        people: [
          {
            person: basePerson,
            checksThisYear: 26,
            accountTypes: [],
            totals: { views: { projected: none, blended: none, ytd: none } },
          },
        ],
        jointAccountTypes: [
          {
            accountType: "Shared Brokerage",
            groupKey: "shared",
            categoryKey: "brokerage",
            overBy: 0,
            capMessages: [],
            parentCategory: "Portfolio",
            hasDiscountBar: false,
            employerMatchLabel: "match",
            isJoint: true,
            soFar: { isEstimated: false, notRecorded: "none" },
            employeeContrib: 2000,
            employerMatch: 0,
            totalContrib: 2000,
            taxSides: taxSidesOf({ afterTax: 2000 }),
            views,
          },
        ],
      }),
    );
    renderWithApp(<ContributionSnapshot />, VIEWER);
    const card = screen.getByText("Shared Brokerage").closest(".rounded-xl")!;
    expect(card).toHaveTextContent(shown);
    expect(card.textContent?.includes("/yr")).toBe(shown.endsWith("/yr"));
    for (const other of Object.values(amounts).filter(
      (n) => n !== amounts[mode as keyof typeof amounts],
    ))
      expect(card).not.toHaveTextContent(`$${other.toLocaleString("en-US")}`);
  });

  it.each([
    {
      who: "an estimate",
      soFar: { isEstimated: true, notRecorded: "none" },
      shows: "$300.00 estimated",
      hides: "Not recorded",
    },
    {
      who: "a part with no figure",
      soFar: { isEstimated: false, notRecorded: "part" },
      shows: "$300.00 part not recorded",
      hides: "estimated",
    },
    {
      who: "no figure at all",
      soFar: { isEstimated: false, notRecorded: "all" },
      shows: "Not recorded",
      hides: "$",
    },
  ])("says so in Year to date for $who", ({ soFar, shows, hides }) => {
    const card = makeAccountType({ soFar });
    const [person] = makeData().people;
    const view = {
      ...card.views.projected,
      employeeContrib: 300,
      employerMatch: 0,
      totalContrib: 300,
    };
    const totals = person!.totals.views.projected;
    shownView.mode = "ytd";
    summary(
      makeData({
        people: [
          {
            ...person,
            accountTypes: [
              { ...card, limit: 0, views: { ...card.views, ytd: view } },
            ],
            totals: { views: { projected: totals, ytd: totals } },
          },
        ],
      }),
    );
    renderWithApp(<ContributionSnapshot />, VIEWER);
    const shown = screen.getByText("401k").closest(".rounded-xl")!;
    expect(shown).toHaveTextContent(shows);
    expect(shown).not.toHaveTextContent(hides);
  });

  it("renders joint account type once without per-person breakdown", () => {
    summary(
      makeData({
        people: [
          {
            person: basePerson,
            checksThisYear: 26,
            accountTypes: [],
            totals: {
              views: {
                projected: {
                  retirementWithoutMatch: 0,
                  retirementWithMatch: 0,
                  portfolioWithoutMatch: 0,
                  portfolioWithMatch: 0,
                  totalWithoutMatch: 0,
                  totalWithMatch: 0,
                },
              },
            },
          },
        ],
        jointAccountTypes: [
          {
            accountType: "brokerage",
            categoryKey: "brokerage",
            overBy: 0,
            capMessages: [],
            parentCategory: "Portfolio",
            hasDiscountBar: false,
            employerMatchLabel: "match",
            isJoint: true,
            soFar: { isEstimated: false, notRecorded: "none" },
            employeeContrib: 2000,
            employerMatch: 0,
            totalContrib: 2000,
            taxSides: taxSidesOf({ afterTax: 2000 }),
            views: Object.fromEntries(
              ["projected", "blended", "ytd"].map((v) => [
                v,
                { employeeContrib: 2000, employerMatch: 0, totalContrib: 2000 },
              ]),
            ),
          },
        ],
      }),
    );
    renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.getByText("brokerage")).toBeInTheDocument();
    expect(screen.getByText(/\(Joint\)/)).toBeInTheDocument();
  });

  it("splits a card by the tax side of the money in the view", () => {
    // The plan is $5,000, all of it pre-tax. So far $1,500 of $2,000 is.
    const [person] = makeData().people;
    const card = makeAccountType();
    const soFar = { ...card.views.projected, employeeContrib: 2000 };
    const mixed = makeAccountType({
      views: { ...card.views, ytd: soFar },
      taxSides: {
        ...card.taxSides,
        ytd: taxSidesOf({ preTax: 1500, taxFree: 500 }).ytd,
      },
    });
    const totals = person!.totals.views.projected;
    summary(
      makeData({
        people: [
          {
            ...person,
            accountTypes: [mixed],
            totals: { views: { projected: totals, ytd: totals } },
          },
        ],
      }),
    );
    const { unmount } = renderWithApp(<ContributionSnapshot />, VIEWER);
    expect(screen.queryByText(/^Pre-Tax:/)).not.toBeInTheDocument();
    unmount();
    shownView.mode = "ytd";
    renderWithApp(<ContributionSnapshot />, VIEWER);
    shownView.mode = "projected";
    expect(screen.getByText(/^Pre-Tax:/)).toHaveTextContent(/\$1,500\.00$/);
    expect(screen.getByText(/^Tax-Free:/)).toHaveTextContent(/\$500\.00$/);
  });

  it("marks a Year to date total that leaves an account's money out", () => {
    // $4,000 recorded in one account, and nothing known of the other.
    const [person] = makeData().people;
    const card = makeAccountType();
    const money = (employeeContrib: number) => ({
      ...card.views.projected,
      employeeContrib,
      employerMatch: 0,
      totalContrib: employeeContrib,
    });
    const known = makeAccountType({
      views: { ...card.views, ytd: money(4000) },
      taxSides: taxSidesOf({ preTax: 4000 }),
    });
    const unknown = makeAccountType({
      accountType: "ira",
      categoryKey: "ira",
      soFar: { isEstimated: false, notRecorded: "all" },
      views: { ...card.views, ytd: money(0) },
      taxSides: taxSidesOf({ preTax: 0 }),
    });
    const totals = person!.totals.views.projected;
    summary(
      makeData({
        people: [
          {
            ...person,
            accountTypes: [known, unknown],
            totals: { views: { projected: totals, ytd: totals } },
          },
        ],
      }),
    );
    shownView.mode = "ytd";
    renderWithApp(<ContributionSnapshot />, VIEWER);
    // The Retirement total and the grand total: $4,000 with a part missing.
    expect(screen.getAllByText("part not recorded")).toHaveLength(2);
  });

  it("says how far over its limit a type is, not one of the type's cards", () => {
    // $15,000 and $12,000 of one type, over its $24,500 limit by $2,500.
    const overLimit = (groupKey: string, employeeContrib: number) =>
      makeAccountType({
        groupKey,
        limit: 24_500,
        views: {
          projected: {
            employeeContrib,
            employerMatch: 0,
            totalContrib: employeeContrib,
            fundingPct: 27_000 / 24_500,
            fundingMissing: 0,
            pctOfSalaryToMax: 0,
          },
        },
      });
    const [person] = makeData().people;
    const accountTypes = [overLimit("a", 15_000), overLimit("b", 12_000)];
    summary(makeData({ people: [{ ...person, accountTypes }] }));
    renderWithApp(<ContributionSnapshot />, VIEWER);
    const texts = screen.getAllByText(/Over by/).map((p) => p.textContent);
    expect(texts).toHaveLength(2);
    for (const text of texts) expect(text).toContain("Over by $2,500");
  });
});
