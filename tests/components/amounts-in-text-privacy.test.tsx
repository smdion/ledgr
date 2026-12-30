/**
 * Privacy mode masks the dollar amounts inside ready-made sentences: a contribution's over-limit
 * message on its card and on a partner's joint card, and a refused save's or a question's words.
 * The page's text guard isn't mounted here: each component masks its own. Fictional household.
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ContributionCard } from "@/components/contributions/contrib-card";
import { ContributionsSection } from "@/components/contributions/contributions-section";
import type { RawContrib } from "@/components/paycheck/types";
import { ConfirmDialog, confirmWithDiff } from "@/components/ui/confirm-dialog";
import { FormError } from "@/components/ui/form-error";
import { ToastContainer } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "@/lib/hooks/use-toast";
import { diffContributionProfileSwap } from "@/lib/pure/contributions/contrib-profile-diff";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

/** $30,000 a year where the limit leaves room for $24,500. */
const overLimit = {
  contributionMethod: "fixed_annual" as const,
  contributionValue: "30000",
  cappedValue: 24_500,
  maxValue: 24_500,
  cap: {
    group: "401k",
    annual: 30_000,
    cappedAnnual: 24_500,
    moneyIn: 0,
    overBy: 5_500,
    limit: 24_500,
    maxEmployee: 24_500,
    othersShare: 0,
    reason: "over-limit" as const,
  },
};

const contrib: RawContrib = {
  id: 1,
  jobId: 10,
  personId: 1,
  accountType: "401k",
  subType: null,
  label: null,
  trackedLabel: null,
  parentCategory: "Retirement",
  taxTreatment: "pre_tax",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  ownership: "individual",
  autoMaximize: false,
  isActive: true,
  targetAnnual: null,
  allocationPriority: 0,
  notes: null,
  performanceAccountId: null,
  ...overLimit,
};

const card = () =>
  render(
    <ContributionCard
      contrib={contrib}
      onUpdateContribution={vi.fn()}
      _methodLabel={(m) => m}
      annualLimit={24_500}
      viewMode="projected"
    />,
  );

const jointCard = () =>
  render(
    <TooltipProvider>
      <ContributionsSection
        rawContribs={[]}
        perContribData={[]}
        viewMode="projected"
        otherJointContribs={[
          {
            id: 2,
            accountType: "401k",
            subType: null,
            label: null,
            taxTreatment: "pre_tax",
            ownerName: "Sam",
            ...overLimit,
          },
        ]}
        onUpdateContrib={vi.fn()}
        isExpanded
        onToggleExpand={vi.fn()}
      />
    </TooltipProvider>,
  );

const REFUSAL = "Alex 401(k): $5,500 over the IRS limit — set it to 0.";
const formError = () => render(<FormError message={REFUSAL} />);
const toastMessage = () => {
  toast.error(REFUSAL);
  return render(<ToastContainer />);
};
const swapQuestion = () => {
  const shown = render(<ConfirmDialog />);
  const fixed = (contributionValue: string) => ({
    "1": { contributionValue, contributionMethod: "fixed_annual" },
  });
  const lines = diffContributionProfileSwap(fixed("5500"), fixed("24500"), [
    { id: 1, accountName: "Alex 401(k)", live: {} },
  ]);
  act(() => void confirmWithDiff("Make this move $5,500?", lines));
  return shown;
};

describe("dollar amounts in ready-made sentences", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    setPrivacyMode(false);
    act(() => void vi.runAllTimers());
    vi.useRealTimers();
  });

  it.each([
    ["a contribution's card", card],
    ["a partner's joint card", jointCard],
    ["a form's error", formError],
    ["a toast", toastMessage],
    ["a question's lines", swapQuestion],
  ])("%s shows them, and masks them in privacy mode", (_where, show) => {
    const open = show();
    expect(open.baseElement).toHaveTextContent("$5,500");
    open.unmount();
    setPrivacyMode(true);
    const masked = show().baseElement;
    expect(masked).not.toHaveTextContent(/\$\s?\d/);
    expect(masked).not.toHaveTextContent(/5,?500/);
    expect(masked).not.toHaveTextContent(/24,?500/);
  });
});
