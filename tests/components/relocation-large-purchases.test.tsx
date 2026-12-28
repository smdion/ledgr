/**
 * A financed large purchase keeps its typed down payment and loan rate
 * from their digits (a saved scenario stores them): 39.3% as 0.393 and
 * 1.1% as 0.011, not 0.39299999999999996 and 0.011000000000000001.
 */
import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { RelocationLargePurchases } from "@/components/tools/relocation/large-purchases";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

type Props = ComponentProps<typeof RelocationLargePurchases>;

const result: Props["result"] = {
  current: {
    annualExpenses: 48000,
    leftOverRate: 0.25,
    fiTarget: 1000000,
  },
  relocation: {
    annualExpenses: 54000,
    leftOverRate: 0.23,
    fiTarget: 1150000,
  },
  annualExpenseDelta: 6000,
  monthlyExpenseDelta: 500,
  percentExpenseIncrease: 0.125,
  leftOverRateDrop: 0.02,
  additionalNestEggNeeded: 150000,
  steadyStateMonthlyFromPurchases: 0,
  retirementAge: 65,
  warnings: [],
  reasons: [],
};

describe("RelocationLargePurchases", () => {
  it("adds a financed purchase with its rates from their digits", () => {
    const setRelocLargePurchases = vi.fn();
    render(
      <RelocationLargePurchases
        result={result}
        purchaseHit={null}
        relocLargePurchases={[]}
        setRelocLargePurchases={setRelocLargePurchases}
        purchaseForm={{
          name: "Example car",
          purchasePrice: "30000",
          purchaseYear: "2030",
          financed: true,
          downPaymentPercent: "39.3",
          loanRate: "1.1",
          loanTermYears: "5",
          ongoingMonthlyCost: "",
          saleProceeds: "",
        }}
        setPurchaseForm={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("+ Add Purchase"));
    fireEvent.click(screen.getByText("Add Purchase"));
    expect(setRelocLargePurchases.mock.calls[0]![0]([])).toEqual([
      expect.objectContaining({ downPaymentPercent: 0.393, loanRate: 0.011 }),
    ]);
  });

  it.each([
    [null, "—"],
    [60000, "−$60,000.00"],
    [-30000, "+$30,000.00"],
  ])("shows the move path's purchase cash %j as %s", (purchaseHit, text) => {
    render(
      <RelocationLargePurchases
        result={result}
        purchaseHit={purchaseHit}
        relocLargePurchases={[
          { id: "a", name: "Home", purchasePrice: 60000, purchaseYear: 2030 },
        ]}
        setRelocLargePurchases={vi.fn()}
        purchaseForm={{
          name: "",
          purchasePrice: "",
          purchaseYear: "",
          financed: false,
          downPaymentPercent: "",
          loanRate: "",
          loanTermYears: "",
          ongoingMonthlyCost: "",
          saleProceeds: "",
        }}
        setPurchaseForm={vi.fn()}
      />,
    );
    expect(screen.queryByText(text)).not.toBeNull();
  });
});
