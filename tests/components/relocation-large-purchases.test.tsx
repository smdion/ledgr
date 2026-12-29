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

const result: NonNullable<Props["result"]> = {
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
        engineResult={null}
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

  // The card's own figure, $1,838.92 a month, counts every purchase listed.
  const every = ["+$1,838.92/mo", "+$22,067.04/yr"];
  it.each([
    ["no projection", null, ["—", ...every]],
    ["loading", undefined, []],
    [
      "a move that makes the purchase",
      { purchaseHit: 60000, purchaseMonthlyCost: 1838.92 },
      ["−$60,000.00", ...every],
    ],
    [
      "a move that skips it",
      { purchaseHit: 0, purchaseMonthlyCost: 0 },
      ["+$0.00", "+$0.00/mo", "+$0.00/yr"],
    ],
    [
      "a net gain",
      { purchaseHit: -30000, purchaseMonthlyCost: 0 },
      ["+$30,000.00", "+$0.00/mo", "+$0.00/yr"],
    ],
  ])("the figure cards with %s", (_name, engine, texts) => {
    const { container } = render(
      <RelocationLargePurchases
        result={{ ...result, steadyStateMonthlyFromPurchases: 1838.92 }}
        engineResult={engine as Props["engineResult"]}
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
    const figures = [...container.querySelectorAll(".text-lg")];
    expect(figures.map((f) => f.textContent).filter(Boolean)).toEqual(texts);
  });
});
