/**
 * Smoke test before the split of tax-buckets/tax-buckets-content.tsx (
 * smoke tests before any split; target-architecture § 8.7).
 * A dated temporary net: the split that replaces the file replaces this
 * test.
 *
 * The "now" breakdown is built the way the server builds it, from the same
 * pure functions (computeTaxBucketBreakdown, computeTaxBucketAnalysis) over
 * an invented snapshot: Ann (50) holds a Traditional 401k and a Roth IRA, Bo
 * a brokerage account. "At Retirement" reads computeTaxBucketProjection over
 * a real engine run of the same household (projection-household.ts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UserProvider } from "@/lib/context/user-context";
import { calculateProjection } from "@/lib/pure/engine";
import { computeTaxBucketBreakdown } from "@/lib/pure/accounts/tax-buckets/tax-buckets";
import { computeTaxBucketAnalysis } from "@/lib/pure/accounts/tax-buckets/tax-bucket-analysis";
import { computeTaxBucketProjection } from "@/lib/pure/accounts/tax-buckets/tax-bucket-projection";
import { taxBucketsReadingOf } from "@/lib/pure/accounts/tax-buckets/now-reading";
import { taxBucketsAtRetirementReadingOf } from "@/lib/pure/accounts/tax-buckets/at-retirement-reading";
import type { PlanPrices } from "@/lib/pure/simulation/dollars";
import {
  AT_RETIREMENT_SAYS,
  NOW_SAYS,
} from "@/lib/config/display-labels/tax-buckets";
import { PORTFOLIO_SENTENCES } from "@/lib/config/display-labels/portfolio-balances";
import { PROJECTION_NOT_CONFIGURED_MESSAGE } from "@/lib/pure/simulation/not-configured";
import { formatCurrency } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import { annAndBo, engineDataFor } from "./projection-household";
import {
  resetTrpcMock,
  setQuery,
  setQueryState,
  type MockOutput,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { TaxBucketsContent } from "@/app/(dashboard)/tax-buckets/tax-buckets-content";
import { hasEditableRothBasis } from "@/app/(dashboard)/tax-buckets/roth-basis-editable";

const people = [
  { id: 1, name: "Ann", birthYear: 1976 },
  { id: 2, name: "Bo", birthYear: 1976 },
];
const perfAccounts = [
  { id: 71, accountType: "401k" as const, ownerPersonId: 1, label: "Ann 401k" },
  {
    id: 72,
    accountType: "ira" as const,
    ownerPersonId: 1,
    label: "Ann Roth IRA",
  },
  {
    id: 73,
    accountType: "brokerage" as const,
    ownerPersonId: 2,
    label: "Bo Brokerage",
  },
];
const snapshotRow = (
  perfId: number,
  taxType: string,
  amount: number,
  parentCategory: string,
) => {
  const p = perfAccounts.find((a) => a.id === perfId)!;
  return {
    // A row's id is its own (`portfolio_accounts.id`), never its account's.
    portfolioAccountId: perfId + 900,
    institution: "Fidelity",
    taxType,
    accountType: p.accountType,
    subType: null,
    label: null,
    parentCategory,
    amount,
    ownerPersonId: p.ownerPersonId,
    performanceAccountId: perfId,
    displayName: p.label,
    accountLabel: p.label,
  };
};

function breakdownAnswer() {
  const breakdown = computeTaxBucketBreakdown(
    {
      accounts: [
        snapshotRow(71, "preTax", 300000, "Retirement"),
        snapshotRow(72, "taxFree", 150000, "Retirement"),
        snapshotRow(73, "afterTax", 250000, "Retirement"),
      ],
    },
    people,
    perfAccounts.map((p) => ({
      id: p.id,
      isActive: true,
      accountType: p.accountType,
      costBasis: p.id === 73 ? "200000" : null,
    })),
  );
  const accounts = computeTaxBucketAnalysis({
    breakdown,
    performanceAccounts: perfAccounts.map((p) => ({
      id: p.id,
      accountType: p.accountType,
      ownerPersonId: p.ownerPersonId,
      isActive: true,
      separationDate: null,
      accountLabel: p.label,
      displayName: p.label,
      institution: "Fidelity",
    })),
    jobLinks: [],
    rothBasisRows: [],
    people,
    currentDate: new Date("2026-06-15"),
  });
  return {
    accounts,
    unknownTypeNotes: [],
    ownerNotes: [],
    basisNotes: [],
    people,
  };
}

const engineData = engineDataFor(calculateProjection(annAndBo()));

beforeEach(() => {
  resetTrpcMock();
  localStorage.clear();
  setNow(breakdownAnswer());
  // The server's composition (readings/tax-buckets-at-retirement.test.ts).
  setAtRetirement(projectedAnswer(), PRICES);
});

/** The "Now" reading over a breakdown. The pure functions' types are wider than the
 *  procedure's output (rothBasisMeta.updatedAt may be a Date before serialization). */
const setNow = (
  answer: ReturnType<typeof breakdownAnswer>,
  hasSnapshot = true,
) =>
  setQuery(
    "projection.readings.getTaxBuckets",
    taxBucketsReadingOf(
      answer,
      hasSnapshot,
    ) as MockOutput<"projection.readings.getTaxBuckets">,
  );

/** The "At Retirement" reading over a projection and its prices. */
const setAtRetirement = (
  projection: ReturnType<typeof projectedAnswer> | null,
  prices: { annualInflation: number | string; planStart: PlanStart },
  more: Partial<Parameters<typeof taxBucketsAtRetirementReadingOf>[0]> = {},
) =>
  setQuery(
    "projection.readings.getTaxBucketsAtRetirement",
    taxBucketsAtRetirementReadingOf({
      projection,
      prices: prices as PlanPrices,
      notConfigured: null,
      hasSnapshot: true,
      people,
      notes: [],
      ...more,
    }) as MockOutput<"projection.readings.getTaxBucketsAtRetirement">,
  );
type PlanStart = { year: number; yearShareLeft: number };

const PRICES = {
  annualInflation: engineData.settings.annualInflation,
  planStart: { year: 2026, yearShareLeft: 1 },
};

/** The At Retirement view of the same household at its transition year. */
const projectedAnswer = () =>
  computeTaxBucketProjection({
    nowEntries: breakdownAnswer().accounts,
    projectionByYear: engineData.result.projectionByYear,
    people,
  });

const renderPage = () =>
  render(
    <UserProvider user={{ name: "Ann", role: "admin", permissions: [] }}>
      <TooltipProvider>
        <TaxBucketsContent />
      </TooltipProvider>
    </UserProvider>,
  );

describe("TaxBucketsContent smoke", () => {
  it("Now: the household total and one card per bucket held", () => {
    renderPage();
    expect(document.body).toHaveTextContent(formatCurrency(700000));
    for (const [label, amount] of [
      ["Traditional", 300000],
      ["Roth IRA", 150000],
      ["Brokerage", 250000],
    ] as const) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      expect(document.body).toHaveTextContent(formatCurrency(amount));
    }
    expect(screen.getByText("Ann 401k")).toBeInTheDocument();
    expect(screen.getByText("Bo Brokerage")).toBeInTheDocument();
  });

  it("Now: a Roth with no basis entered says so, and splits none of its money", () => {
    renderPage();
    expect(screen.getByText("Roth basis").nextSibling).toHaveTextContent(
      "—not entered",
    );
    expect(screen.queryByText("Contribution basis")).toBeNull();
  });

  it("At Retirement switches to the projected figures and back", () => {
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "At Retirement" }));
    // The projected figures at the household's transition year, never
    // today's.
    const projected = projectedAnswer();
    expect(projected.transitionYear).not.toBeNull();
    expect(document.body).toHaveTextContent(String(projected.transitionYear));
    expect(document.body).toHaveTextContent(
      formatCurrency(sumBy(projected.entries, (e) => e.balance)),
    );
    expect(document.body).not.toHaveTextContent(formatCurrency(700000));
    fireEvent.click(screen.getByRole("tab", { name: "Now" }));
    expect(document.body).toHaveTextContent(formatCurrency(700000));
  });

  it("At Retirement's Today's $ dates the last working year's close from the projection's start, not the clock's", () => {
    // A snapshot from last year's July: half of the engine's year 0 is left.
    const asOfYear = new Date().getFullYear() - 1;
    const projected = projectedAnswer();
    setAtRetirement(projected, {
      annualInflation: "0.03",
      planStart: { year: asOfYear, yearShareLeft: 0.5 },
    });
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "At Retirement" }));
    const nominal = sumBy(projected.entries, (e) => e.balance);
    const years = projected.transitionYear! - asOfYear;
    expect(document.body).toHaveTextContent(
      formatCurrency(nominal / Math.pow(1.03, years + 0.5)),
    );
  });

  it("At Retirement shows today's balances as they are when retirement starts this year", () => {
    const projected = { ...projectedAnswer(), retirementStartsThisYear: true };
    setAtRetirement(projected, {
      annualInflation: "0.03",
      planStart: { year: projected.transitionYear!, yearShareLeft: 1 },
    });
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "At Retirement" }));
    expect(document.body).toHaveTextContent(
      formatCurrency(sumBy(projected.entries, (e) => e.balance)),
    );
  });

  it("Now: money with no owner among the people is called out beside the split", () => {
    const answer = breakdownAnswer();
    setNow({
      ...answer,
      accounts: answer.accounts.map((a) =>
        a.displayName === "Ann 401k"
          ? { ...a, ownerPersonId: 99, slices: [], ruleOf55: null }
          : a,
      ),
    });
    renderPage();
    expect(document.body).toHaveTextContent(
      `${formatCurrency(300000)} in accounts with no single owner among the household's people, not included in this split`,
    );
  });

  it("Now: no basis editor for an account whose owner isn't among the people", () => {
    const answer = breakdownAnswer();
    const gone = (a: (typeof answer.accounts)[number]) =>
      a.displayName === "Ann Roth IRA"
        ? { ...a, ownerPersonId: 99, ownerName: null }
        : a;
    expect(answer.accounts.filter(hasEditableRothBasis)).toHaveLength(1);
    expect(answer.accounts.map(gone).filter(hasEditableRothBasis)).toEqual([]);
    setNow({ ...answer, accounts: answer.accounts.map(gone) });
    renderPage();
    expect(screen.queryByText("Edit basis")).toBeNull();
  });

  it("Now with no snapshot saved says so, links to Portfolio and shows no card", () => {
    setNow({ ...breakdownAnswer(), accounts: [] }, false);
    renderPage();
    expect(document.body).toHaveTextContent(NOW_SAYS);
    expect(document.body).toHaveTextContent(PORTFOLIO_SENTENCES.noSnapshot);
    expect(
      screen.getByRole("link", { name: "Portfolio page" }),
    ).toHaveAttribute("href", "/portfolio");
    expect(screen.queryByText("Total across these buckets")).toBeNull();
    expect(document.body).not.toHaveTextContent(formatCurrency(0));
    expect(screen.queryByText("Ann 401k")).toBeNull();
  });

  it("At Retirement with no transition left says so, with no money and no bucket", () => {
    setAtRetirement(
      { ...projectedAnswer(), transitionYear: null, entries: [] },
      PRICES,
    );
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "At Retirement" }));
    expect(document.body).toHaveTextContent(
      AT_RETIREMENT_SAYS.noTransition.message,
    );
    expect(document.body).toHaveTextContent(AT_RETIREMENT_SAYS.noYear);
    expect(screen.queryByText("Total across these buckets")).toBeNull();
    expect(document.body).not.toHaveTextContent(formatCurrency(0));
    expect(screen.queryByText("Ann 401k")).toBeNull();
  });

  const openAtRetirement = () => {
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "At Retirement" }));
    expect(document.body).not.toHaveTextContent(formatCurrency(0));
  };
  const noYear = () =>
    screen.queryByText(AT_RETIREMENT_SAYS.noTransition.message);

  it("At Retirement shows the load error, not an empty state, when the query fails", () => {
    setQuery("projection.readings.getTaxBucketsAtRetirement", undefined);
    setQueryState("projection.readings.getTaxBucketsAtRetirement", {
      error: new Error("boom"),
    });
    openAtRetirement();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load");
    expect(noYear()).toBeNull();
  });

  it("At Retirement gives the reason the projection isn't set up", () => {
    setAtRetirement(null, PRICES, { notConfigured: "no_growth_choice" });
    openAtRetirement();
    expect(document.body).toHaveTextContent(
      PROJECTION_NOT_CONFIGURED_MESSAGE.no_growth_choice,
    );
    expect(noYear()).toBeNull();
  });

  it("At Retirement with nothing set up says there is no retirement data", () => {
    setAtRetirement(null, PRICES);
    openAtRetirement();
    expect(document.body).toHaveTextContent("No retirement data available.");
    expect(noYear()).toBeNull();
  });

  it("At Retirement with a plan but no snapshot shows the snapshot line and no card", () => {
    setNow({ ...breakdownAnswer(), accounts: [] }, false);
    setAtRetirement({ ...projectedAnswer(), entries: [] }, PRICES, {
      hasSnapshot: false,
    });
    openAtRetirement();
    expect(document.body).toHaveTextContent(PORTFOLIO_SENTENCES.noSnapshot);
    expect(screen.queryByText("Total across these buckets")).toBeNull();
    expect(noYear()).toBeNull();
  });

  it("At Retirement says so when retirement starts this year", () => {
    setAtRetirement(
      { ...projectedAnswer(), retirementStartsThisYear: true },
      PRICES,
    );
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "At Retirement" }));
    expect(document.body).toHaveTextContent("Retirement starts this year");
  });
});
