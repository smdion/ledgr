/**
 * A financed large purchase keeps its typed down payment and loan rate
 * from their digits (a saved scenario stores them): 39.3% as 0.393 and
 * 1.1% as 0.011, not 0.39299999999999996 and 0.011000000000000001. One
 * line says why the FI target doesn't rise with a purchase's loan.
 */
import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { RelocationLargePurchases } from "@/components/tools/relocation/large-purchases";
import { PURCHASE_LOANS_END } from "@/lib/config/display-labels/relocation";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

type Props = ComponentProps<typeof RelocationLargePurchases>;

const typedCar: Props["purchaseForm"] = {
  name: "Example car",
  purchasePrice: "30000",
  purchaseYear: "2030",
  financed: true,
  downPaymentPercent: "39.3",
  loanRate: "1.1",
  loanTermYears: "5",
  ongoingMonthlyCost: "",
  saleProceeds: "",
};

const panel = (
  relocLargePurchases: Props["relocLargePurchases"],
  setRelocLargePurchases = vi.fn(),
) => (
  <RelocationLargePurchases
    relocLargePurchases={relocLargePurchases}
    setRelocLargePurchases={setRelocLargePurchases}
    purchaseForm={typedCar}
    setPurchaseForm={vi.fn()}
  />
);

describe("RelocationLargePurchases", () => {
  it("adds a financed purchase with its rates from their digits", () => {
    const setRelocLargePurchases = vi.fn();
    render(panel([], setRelocLargePurchases));
    fireEvent.click(screen.getByText("+ Add Purchase"));
    fireEvent.click(screen.getByText("Add Purchase"));
    expect(setRelocLargePurchases.mock.calls[0]![0]([])).toEqual([
      expect.objectContaining({ downPaymentPercent: 0.393, loanRate: 0.011 }),
    ]);
  });

  it("says loan payments aren't in the FI target only when a purchase is financed", () => {
    const home = {
      id: "a",
      name: "Home",
      purchasePrice: 60000,
      purchaseYear: 2030,
    };
    const { rerender } = render(panel([home]));
    expect(screen.queryByText(PURCHASE_LOANS_END)).toBeNull();
    rerender(
      panel([
        { ...home, downPaymentPercent: 0.2, loanRate: 0.06, loanTermYears: 30 },
      ]),
    );
    expect(screen.getByText(PURCHASE_LOANS_END)).toBeInTheDocument();
  });
});
