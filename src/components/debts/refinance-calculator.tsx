"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { TextAction } from "@/components/ui/text-action";
import { FormField, FormInput, FormSelect } from "@/components/forms";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils/format";
import { gainLossTextColor } from "@/lib/utils/colors";
import { loanPaidOffNote } from "@/lib/config/display-labels";
import { compareRefinance } from "@/lib/pure/debts/refinance";
import { HelpTip } from "@/components/ui/help-tip";
import { LOAN_TIPS } from "@/lib/config/display-labels/debt-help";
import { DEFAULT_REFI_CLOSING_COSTS } from "@/lib/constants";
import type { LoanSummary } from "./types";

/** The refinance calculator, or a paid-off note once the loan's Paid Off Date is reached. */
export function RefinanceCard({ loan }: { loan: LoanSummary }) {
  if (!loan.paidOffDate) return <RefinanceCalculator currentLoan={loan} />;
  return (
    <Card title="Refinance Calculator" className="mb-6">
      <p className="text-muted text-sm">
        {loanPaidOffNote(loan.name, formatDate(loan.paidOffDate, "short"))}
      </p>
    </Card>
  );
}

export function RefinanceCalculator({
  currentLoan,
}: {
  currentLoan: LoanSummary;
}) {
  const [showRefi, setShowRefi] = useState(false);
  const [refiRate, setRefiRate] = useState("");
  const [refiTerm, setRefiTerm] = useState("30");
  const [refiClosingCosts, setRefiClosingCosts] = useState(
    DEFAULT_REFI_CLOSING_COSTS,
  );

  if (!showRefi) {
    return (
      <Card title="Refinance Calculator" className="mb-6">
        <TextAction tone="link" onClick={() => setShowRefi(true)}>
          Compare a refinance scenario...
        </TextAction>
      </Card>
    );
  }

  const balance = currentLoan.currentBalance;
  const closingCosts = parseFloat(refiClosingCosts) || 0;
  const currentRemainingInterest =
    currentLoan.totalInterestLife - currentLoan.totalInterestPaid;
  const currentMonthly = currentLoan.monthlyPI;
  const {
    newMonthly,
    newTotalInterest,
    monthlySavings,
    netSavings,
    breakEvenMonths,
  } = compareRefinance({
    balance,
    monthlyPI: currentMonthly,
    remainingInterest: currentRemainingInterest,
    annualRate: parseFloat(refiRate) / 100,
    termYears: parseInt(refiTerm),
    closingCosts,
  });

  return (
    <Card title="Refinance Calculator" className="mb-6">
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FormField label="New Interest Rate (%)">
          <FormInput
            type="number"
            step="0.125"
            value={refiRate}
            onChange={(e) => setRefiRate(e.target.value)}
            placeholder="5.5"
          />
        </FormField>
        <FormField label="New Term (years)">
          <FormSelect
            value={refiTerm}
            onChange={(e) => setRefiTerm(e.target.value)}
          >
            <option value="15">15 years</option>
            <option value="20">20 years</option>
            <option value="25">25 years</option>
            <option value="30">30 years</option>
          </FormSelect>
        </FormField>
        <FormField label="Closing Costs ($)">
          <FormInput
            type="number"
            value={refiClosingCosts}
            onChange={(e) => setRefiClosingCosts(e.target.value)}
          />
        </FormField>
      </div>

      {refiRate && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
            <div>
              <p className="text-muted">Current Payment</p>
              <p className="text-lg font-semibold">
                {formatCurrency(currentMonthly)}
              </p>
            </div>
            <div>
              <p className="text-muted">New Payment</p>
              <p className="text-lg font-semibold">
                {formatCurrency(newMonthly)}
              </p>
              {monthlySavings > 0 && (
                <p className="text-caption text-green-600">
                  Save {formatCurrency(monthlySavings)}/mo
                </p>
              )}
              {monthlySavings < 0 && (
                <p className="text-caption text-red-500">
                  +{formatCurrency(Math.abs(monthlySavings))}/mo
                </p>
              )}
            </div>
            <div>
              <p className="text-muted">Remaining Interest (Current)</p>
              <p className="text-lg font-semibold">
                {formatCurrency(currentRemainingInterest)}
              </p>
            </div>
            <div>
              <p className="text-muted">New Total Interest</p>
              <p className="text-lg font-semibold">
                {formatCurrency(newTotalInterest)}
              </p>
            </div>
            <div>
              <p className="text-muted">
                Net Savings
                <HelpTip text={LOAN_TIPS.refinanceSavings} />
              </p>
              <p
                className={`text-lg font-semibold ${gainLossTextColor(netSavings, "bad")}`}
              >
                {formatCurrency(Math.abs(netSavings))}
                <span className="ml-1 text-xs font-normal">
                  {netSavings > 0 ? "saved" : "more"}
                </span>
              </p>
              {closingCosts > 0 && breakEvenMonths > 0 && (
                <p className="text-caption text-faint">
                  ~{formatNumber(breakEvenMonths)} months to break even
                </p>
              )}
            </div>
          </div>
          <p className="text-caption text-faint">
            Comparison: remaining interest on current loan (
            {currentLoan.remainingMonths} months left) vs. new {refiTerm}-year
            loan at {refiRate}% on {formatCurrency(balance)} balance.
            {closingCosts > 0
              ? ` Includes ${formatCurrency(closingCosts)} closing costs.`
              : ""}
          </p>
        </div>
      )}

      <TextAction
        tone="muted"
        className="mt-3"
        onClick={() => setShowRefi(false)}
      >
        Hide refinance calculator
      </TextAction>
    </Card>
  );
}
