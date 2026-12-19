/**
 * The Savings page's Total Saved card splits the total into the emergency
 * fund and the sinking funds, which add up to it. Total Saved holds the fund
 * with its self-loans repaid, so a loan counts once, in the fund's line.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
afterEach(cleanup);

import { SummaryCards } from "@/components/savings/summary-cards";
import { calculateEFund } from "@/lib/pure/savings/efund";

/** The amount beside a Total Saved row label (another card is titled
 *  "Emergency Fund" too). */
function valueBeside(label: string): string | null {
  const row = screen
    .getAllByText(label)
    .find((el) => el.classList.contains("text-muted"));
  return row?.nextElementSibling?.textContent ?? null;
}

describe("SummaryCards: Total Saved split", () => {
  // Fund recorded at $8,000 with $2,000 loaned out; a $3,000 vacation fund.
  const efund = calculateEFund({
    emergencyFundBalance: 8000,
    outstandingSelfLoans: 2000,
    essentialMonthlyExpenses: 2500,
    targetMonths: 4,
    asOfDate: new Date("2026-06-01"),
  });
  // The goal list carries the fund at its with-repay balance.
  const totalSaved = 3000 + efund.balanceWithRepay;

  it("splits Total Saved into the fund with repay and the sinking funds", () => {
    render(
      <SummaryCards
        savings={{ totalSaved, goals: [], warnings: [] }}
        efund={efund}
      />,
    );
    expect(valueBeside("Emergency Fund (with repay)")).toBe("$10,000.00");
    expect(valueBeside("Sinking Funds")).toBe("$3,000.00");
  });

  it("splits a household with no self-loan", () => {
    const noLoan = calculateEFund({
      emergencyFundBalance: 8000,
      outstandingSelfLoans: 0,
      essentialMonthlyExpenses: 2500,
      targetMonths: 4,
      asOfDate: new Date("2026-06-01"),
    });
    render(
      <SummaryCards
        savings={{ totalSaved: 11000, goals: [], warnings: [] }}
        efund={noLoan}
      />,
    );
    expect(valueBeside("Emergency Fund")).toBe("$8,000.00");
    expect(screen.queryByText("Emergency Fund (with repay)")).toBeNull();
    expect(valueBeside("Sinking Funds")).toBe("$3,000.00");
  });
});
