import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";
import { expectLabelReachesControl } from "../label-click";

// Smoke tests for src/components/debts/mortgage-settings.tsx — loan
// CRUD + extra-payment CRUD settings tab. src/components/mortgage/ had no
// tests at all prior to this. confirm() is mocked to auto-resolve true (the
// pattern used in tests/components/portfolio-content-smoke.test.tsx),
// Button is used unmocked (thin styled <button>).

let currentRole: "admin" | "viewer" = "admin";

vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn(async () => true),
}));

const mockLoans = [
  {
    id: 1,
    name: "Original 30yr",
    isActive: false,
    refinancedFromId: null,
    principalAndInterest: "1850.25",
    pmi: "0",
    insuranceAndTaxes: "400",
    totalEscrow: "400",
    interestRate: "0.065",
    termYears: 30,
    originalLoanAmount: "280000",
    firstPaymentDate: "2020-01-01",
  },
  {
    id: 2,
    name: "Refi 20yr",
    isActive: true,
    refinancedFromId: 1,
    principalAndInterest: "1600.00",
    pmi: "0",
    insuranceAndTaxes: "400",
    totalEscrow: "400",
    interestRate: "0.045",
    termYears: 20,
    originalLoanAmount: "260000",
    firstPaymentDate: "2023-01-01",
  },
];

const mockExtraPayments = [
  {
    id: 10,
    loanId: 2,
    paymentDate: "2024-06-01",
    startDate: null,
    endDate: null,
    amount: "5000",
    notes: "Bonus",
  },
];

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
import {
  mutationCalls,
  resetTrpcMock,
  setQuery,
  utilsCalls,
} from "../trpc-mock";

import { MortgageSettings } from "@/components/debts/mortgage-settings";

describe("MortgageSettings smoke", () => {
  beforeEach(() => {
    currentRole = "admin";
    resetTrpcMock();
    // By reference: a test that empties mockLoans empties the query's data.
    setQuery("mortgage.mortgageLoans.list", mockLoans);
    setQuery("mortgage.mortgageExtraPayments.list", mockExtraPayments);
    setQuery("assets.getHome", {
      id: 1,
      purchasePrice: "350000",
      estimatedValue: "420000",
    });
  });

  it("a loan added with no home entered asks for the home, and saves both", () => {
    setQuery("assets.getHome", null);
    renderWithApp(<MortgageSettings />, { role: currentRole });
    fireEvent.click(screen.getByRole("button", { name: "+ Add Loan" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Primary 30yr"), {
      target: { value: "First Loan" },
    });
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    // A home under Other Assets would count twice: said where the home is typed.
    expect(screen.getByRole("link", { name: "Assets" })).toHaveAttribute(
      "href",
      "/assets",
    );
    fireEvent.change(screen.getByLabelText("Home Purchase Price"), {
      target: { value: "300000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(mutationCalls("mortgage.mortgageLoans.create")).toEqual([
      expect.objectContaining({
        name: "First Loan",
        home: { purchasePrice: "300000", estimatedValue: null },
      }),
    ]);
  });

  it("with a home entered, a new loan sends none and names the House page", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    fireEvent.click(screen.getByRole("button", { name: "+ Add Loan" }));
    expect(screen.queryByLabelText("Home Purchase Price")).toBeNull();
    expect(screen.getByRole("link", { name: "House" })).toHaveAttribute(
      "href",
      "/house",
    );
  });

  it("renders loan cards, refinance chain, and extra payments table", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    expect(screen.getByText("Mortgage Loans")).toBeInTheDocument();
    expect(screen.getByText("Refinance Chain")).toBeInTheDocument();
    expect(screen.getAllByText("Original 30yr").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Refi 20yr").length).toBeGreaterThan(0);
    expect(screen.getByText("Extra Payments")).toBeInTheDocument();
    expect(screen.getByText("Bonus")).toBeInTheDocument();
  });

  // No calculation reads whether an extra payment was marked as already made,
  // so the form doesn't ask and the table doesn't say.
  it("neither asks nor says whether an extra payment is historical", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    expect(screen.queryByText("Historical")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "+ Add Extra Payment" }),
    );
    expect(screen.queryByText("Historical (already paid)")).toBeNull();
  });

  it("shows refinanced-from note on the loan that has a refinancedFromId", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    expect(
      screen.getByText(/Refinanced from: Original 30yr/),
    ).toBeInTheDocument();
  });

  it("hides admin edit/delete/add affordances for a viewer", () => {
    currentRole = "viewer";
    renderWithApp(<MortgageSettings />, { role: currentRole });
    expect(screen.queryByText("+ Add Loan")).toBeNull();
    expect(screen.queryByText("+ Add Extra Payment")).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("opens the add-loan form and creates a loan on Save", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    fireEvent.click(screen.getByRole("button", { name: "+ Add Loan" }));
    expect(screen.getByText("New Loan")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("e.g. Primary 30yr"), {
      target: { value: "New Loan Name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(mutationCalls("mortgage.mortgageLoans.create")).toContainEqual(
      expect.objectContaining({ name: "New Loan Name" }),
    );
    // Every mortgage figure (payoff summary, Debt Payoff) and Net Worth's
    // mortgage balance refresh, not just the loan list.
    expect(utilsCalls("mortgage.invalidate")).not.toHaveLength(0);
    expect(utilsCalls("netWorth.invalidate")).not.toHaveLength(0);
  });

  it("the add-loan form's labels reach their fields", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    fireEvent.click(screen.getByRole("button", { name: "+ Add Loan" }));
    for (const name of ["Loan Name", "Term (years)", "Refinanced From"])
      expectLabelReachesControl(name);
  });

  it("an edited loan saves the payoff date entered, and an empty one as none", () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    expectLabelReachesControl("Paid Off Date");
    const field = screen.getByLabelText("Paid Off Date");
    expect(field).toHaveValue("");
    fireEvent.change(field, { target: { value: "2022-12-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("mortgage.mortgageLoans.update")).toContainEqual(
      expect.objectContaining({ id: 1, paidOffDate: "2022-12-15" }),
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("mortgage.mortgageLoans.update")).toContainEqual(
      expect.objectContaining({ id: 2, paidOffDate: null }),
    );
  });

  it("deletes a loan after confirming", async () => {
    renderWithApp(<MortgageSettings />, { role: currentRole });
    const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButtons[0]!);
    await Promise.resolve();
    await Promise.resolve();
    expect(mutationCalls("mortgage.mortgageLoans.delete")).not.toHaveLength(0);
  });

  it("shows 'No loans configured' when there are no loans", () => {
    mockLoans.length = 0;
    renderWithApp(<MortgageSettings />, { role: currentRole });
    expect(screen.getByText("No loans configured.")).toBeInTheDocument();
    // Restore for subsequent tests via re-push (splice-based mutation above
    // only affects this test's render since data is read fresh each render;
    // re-seed is handled by module reset between files).
    mockLoans.push(
      {
        id: 1,
        name: "Original 30yr",
        isActive: false,
        refinancedFromId: null,
        principalAndInterest: "1850.25",
        pmi: "0",
        insuranceAndTaxes: "400",
        totalEscrow: "400",
        interestRate: "0.065",
        termYears: 30,
        originalLoanAmount: "280000",
        firstPaymentDate: "2020-01-01",
      },
      {
        id: 2,
        name: "Refi 20yr",
        isActive: true,
        refinancedFromId: 1,
        principalAndInterest: "1600.00",
        pmi: "0",
        insuranceAndTaxes: "400",
        totalEscrow: "400",
        interestRate: "0.045",
        termYears: 20,
        originalLoanAmount: "260000",
        firstPaymentDate: "2023-01-01",
      },
    );
  });
});
