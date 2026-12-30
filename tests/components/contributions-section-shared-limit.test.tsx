/**
 * ContributionsSection's shared-limit line: "($X used)" counts the money the IRS limit counts.
 * For an HSA that is the employer's money too (matchCountsTowardLimit). Fictional household.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ContributionsSection } from "@/components/contributions/contributions-section";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { RawContrib } from "@/components/paycheck/types";
import type { PerContribView } from "@/lib/hooks/use-paycheck-person-views";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/contributions/contrib-card", () => ({
  ContributionCard: () => null,
}));

const row = (
  id: number,
  accountType: RawContrib["accountType"],
): RawContrib => ({
  id,
  jobId: 10,
  personId: 1,
  accountType,
  subType: null,
  label: null,
  trackedLabel: null,
  parentCategory: "Retirement",
  taxTreatment: "pre_tax",
  contributionMethod: "fixed_annual",
  contributionValue: "0",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: "self_only",
  ownership: "individual",
  autoMaximize: false,
  isActive: true,
  targetAnnual: null,
  allocationPriority: 0,
  notes: null,
  performanceAccountId: null,
});

/** Two of Alex's rows under one limit: $2,000 with a $1,000 employer match, and $1,500. */
function renderGroup(
  accountType: RawContrib["accountType"],
  limit: number,
  /** The limit counts the employer's money (the account type's config). */
  matchCounts: boolean,
) {
  const view = (
    contribId: number,
    annualAmount: number,
    employerMatchAnnual: number,
    siblingAnnualTotal: number,
  ): PerContribView => ({
    contribId,
    annualAmount,
    employerMatchAnnual,
    employerMatch: {
      projected: employerMatchAnnual,
      blended: employerMatchAnnual,
      ytd: employerMatchAnnual,
    },
    limit,
    siblingAnnualTotal,
    limitGroup: accountType,
  });
  // A row's siblings: the other row's money, and its match where the limit counts it.
  render(
    <TooltipProvider>
      <ContributionsSection
        viewMode="projected"
        rawContribs={[row(1, accountType), row(2, accountType)]}
        perContribData={[
          view(1, 2_000, 1_000, 1_500),
          view(2, 1_500, 0, 2_000 + (matchCounts ? 1_000 : 0)),
        ]}
        onUpdateContrib={vi.fn()}
        isExpanded
        onToggleExpand={vi.fn()}
      />
    </TooltipProvider>,
  );
}

describe("ContributionsSection shared-limit line", () => {
  it("counts an HSA's employer money toward the limit, as the IRS does", () => {
    renderGroup("hsa", 4_400, true);
    // $2,000 + $1,000 match + $1,500 is over the $4,400 limit.
    expect(screen.getByText("($4,500.00 used)")).toBeTruthy();
  });

  it("leaves a 401(k)'s match out, as its employee limit does", () => {
    renderGroup("401k", 23_500, false);
    expect(screen.getByText("($3,500.00 used)")).toBeTruthy();
  });
});
