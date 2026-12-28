/**
 * Mortgage calculator: amortizes each loan independently, follows refinance chains
 * (`refinancedFromId`), and compares extra-payment and what-if schedules against the baseline.
 */
import { payCalendarDay } from "../../utils/date";
import type {
  MortgageInput,
  MortgageResult,
  MortgageLoanInput,
  MortgageLoanResult,
  MortgageWhatIf,
  MortgageWhatIfResult,
  AmortizationEntry,
  MortgageExtraPayment,
} from "./mortgage.types";
import {
  droppedExtrasWarnings,
  inputWarnings,
  isSameMonth,
  monthlyInterest,
} from "./mortgage-extras";
import {
  addMonths,
  leftOutLoanNotes,
  loanEndedOn,
  payoff,
  rowsBefore,
} from "./loan-dates";
import { liveBalanceOf, type LiveBalance } from "./live-balance";
import { loanRefinance, refinanceChain } from "./refinance-chain";
import { roundToCents, safeDivide, sumBy } from "../../utils/math";
import { AMORTIZATION_BALANCE_TOLERANCE } from "../../constants";

export function calculateMortgage(input: MortgageInput): MortgageResult {
  const { loans, extraPayments, whatIfScenarios, asOfDate } = input;
  const currentDate = input.currentDate ?? asOfDate;
  const warnings = inputWarnings(loans, extraPayments);

  // Amortize every loan to its end (`loanEndedOn`); an active one paid off by then owes nothing.
  const loanResults: MortgageLoanResult[] = [];
  const historicalResults: MortgageLoanResult[] = [];
  for (const loan of loans) {
    const end = loanEndedOn(loan, loans, asOfDate);
    const refinanced = loans.some((l) => l.refinancedFromId === loan.id);
    const result = amortizeLoan(
      loan,
      extraPayments,
      asOfDate,
      currentDate,
      end,
      refinanced,
    );
    if (loan.isActive) {
      loanResults.push(end ? payoff(loan, result, end) : result);
      continue;
    }
    const last = result.amortizationSchedule.at(-1);
    historicalResults.push({
      ...result,
      wasRefinanced: refinanced,
      paidOffDate: end,
      endedBalance: end ? (last?.balance ?? 0) : undefined,
    });
  }

  warnings.push(
    ...droppedExtrasWarnings(extraPayments, [
      ...loanResults,
      ...historicalResults,
    ]),
    ...leftOutLoanNotes(loans),
  );

  const loanHistory = loans.map((loan) => {
    const refinancedInto = loans.find((l) => l.refinancedFromId === loan.id);
    const ofLoan = (r: MortgageLoanResult) => r.loanId === loan.id;
    const ended = historicalResults.find(ofLoan) ?? loanResults.find(ofLoan);
    return {
      loanId: loan.id,
      name: loan.name,
      isActive: loan.isActive,
      interestRate: loan.interestRate,
      refinancedInto: refinancedInto?.name,
      paidOffDate: ended?.paidOffDate,
      endedBalance: ended?.endedBalance,
    };
  });

  // Each what-if, on its loan or else on every active loan, against that loan's schedule.
  const whatIfResults: MortgageWhatIfResult[] = [];
  for (const scenario of whatIfScenarios) {
    const targetLoans = scenario.loanId
      ? loans.filter((l) => l.isActive && l.id === scenario.loanId)
      : loans.filter((l) => l.isActive);
    for (const loan of targetLoans) {
      const baseline = loanResults.find((r) => r.loanId === loan.id);
      if (!baseline) continue;
      const result = amortizeWhatIf(
        loan,
        extraPayments,
        payCalendarDay(asOfDate),
        scenario,
        baseline.paidOffDate,
        liveBalanceOf(loan, asOfDate, currentDate, baseline.paidOffDate),
      );
      whatIfResults.push({
        scenarioId: scenario.id,
        label: `${loan.name}: ${scenario.label}`,
        payoffDate: result.payoffDate,
        totalInterest: result.totalInterestLife,
        interestSaved: roundToCents(
          baseline.totalInterestLife - result.totalInterestLife,
        ),
        monthsSaved: baseline.amortizationSchedule.length - result.totalMonths,
      });
    }
  }

  // Each active loan's months saved over its own refinance chain.
  const withRefinance = loanResults.map((r) => {
    const chain = refinanceChain(loans, r.loanId);
    const refinance = loanRefinance(r, chain, historicalResults);
    return refinance ? { ...r, refinance } : r;
  });

  return {
    loans: withRefinance,
    historicalLoans: historicalResults,
    loanHistory,
    whatIfResults,
    warnings,
  };
}

/**
 * Amortizes one loan with and without its extra payments (interest saved, months ahead) and
 * computes current status. An ended loan's schedule stops at `endDate` (`rowsBefore`); the
 * standard one too only when a refinance ended it, so a payoff counts as paid ahead. A lender's
 * balance (`liveBalanceOf`) is what is owed now, and the rest of the schedule runs from it.
 */
function amortizeLoan(
  loan: MortgageLoanInput,
  extraPayments: MortgageExtraPayment[],
  asOfDate: Date,
  currentDate: Date,
  endDate?: Date,
  refinanced = false,
): MortgageLoanResult {
  const loanExtras = extraPayments.filter((ep) => ep.loanId === loan.id);
  const live = liveBalanceOf(loan, asOfDate, currentDate, endDate);
  const schedule = rowsBefore(
    buildAmortization(loan, loanExtras, live),
    endDate,
  );
  const fullStandardSchedule = buildAmortization(loan, []); // baseline without extras (full term)
  const standardSchedule = refinanced
    ? rowsBefore(fullStandardSchedule, endDate)
    : fullStandardSchedule;

  // Walk the schedule to find where we are today (or end of loan life for historical)
  const effectiveDate = endDate && endDate < asOfDate ? endDate : asOfDate;
  const paid = paidThrough(loan, schedule, effectiveDate);
  let currentBalance = live?.balance ?? paid.balance;
  let totalInterestPaid = paid.interest;

  if (endDate && endDate < asOfDate && schedule.length > 0) {
    currentBalance = schedule[schedule.length - 1]!.balance;
    totalInterestPaid = sumBy(schedule, (e) => e.interest);
  }

  // The balance with no lender's, kept to compare.
  const calculatedBalance =
    live &&
    roundToCents(
      paidThrough(loan, buildAmortization(loan, loanExtras), asOfDate).balance,
    );

  const payoffPercent = Number(
    safeDivide(loan.originalBalance - currentBalance, loan.originalBalance) ??
      0,
  );

  const totalInterestLife = sumBy(schedule, (e) => e.interest);
  const standardInterestLife = sumBy(standardSchedule, (e) => e.interest);
  const totalInterestSaved = roundToCents(
    standardInterestLife - totalInterestLife,
  );

  const remainingEntries = endDate
    ? []
    : schedule.filter((e) => e.date > asOfDate);
  const remainingMonths = remainingEntries.length;
  const monthsAheadOfSchedule = standardSchedule.length - schedule.length;

  const lastEntry = schedule[schedule.length - 1];
  const payoffDate = lastEntry?.date ?? loan.startDate;

  // An ended loan's full-term standard interest and months left, as remainingMonths counts them.
  const fullTermStandardInterest = endDate
    ? roundToCents(sumBy(fullStandardSchedule, (e) => e.interest))
    : undefined;
  const fullTermStandardRemainingMonths = endDate
    ? fullStandardSchedule.filter((e) => e.date > asOfDate).length
    : undefined;

  return {
    loanId: loan.id,
    name: loan.name,
    originalBalance: loan.originalBalance,
    currentBalance: roundToCents(currentBalance),
    monthlyPI: loan.monthlyPI,
    owedFrom: addMonths(loan.startDate, -1),
    payoffPercent,
    totalInterestPaid: roundToCents(totalInterestPaid),
    totalInterestLife: roundToCents(totalInterestLife),
    totalInterestSaved,
    remainingMonths,
    monthsAheadOfSchedule,
    payoffDate,
    amortizationSchedule: schedule,
    fullTermStandardInterest,
    fullTermStandardRemainingMonths,
    apiBalance: live?.balance,
    apiBalanceDate: live && loan.apiBalanceDate,
    calculatedBalance,
  };
}

/** What a schedule's payments through `date` leave owed, and the interest they paid. */
function paidThrough(
  loan: MortgageLoanInput,
  schedule: AmortizationEntry[],
  date: Date,
): { balance: number; interest: number } {
  const made = schedule.filter((entry) => entry.date <= date);
  return {
    balance: made.at(-1)?.balance ?? loan.originalBalance,
    interest: sumBy(made, (entry) => entry.interest),
  };
}

/** What-if: the extras already made, plus from next month (or the first payment's, if later)
 *  the scenario's one-time payment once and its monthly extra every month, from the lender's
 *  balance as the baseline runs, cut at the loan's end. Returns the payoff date, total interest
 *  and months, to compare with the baseline. */
function amortizeWhatIf(
  loan: MortgageLoanInput,
  existingExtras: MortgageExtraPayment[],
  asOfDate: ReturnType<typeof payCalendarDay>,
  scenario: MortgageWhatIf,
  end: Date | undefined,
  live: LiveBalance | undefined,
): { payoffDate: Date; totalInterestLife: number; totalMonths: number } {
  const whatIfExtras = existingExtras.filter((ep) => ep.loanId === loan.id);
  const monthOf = (d: Date, ahead: number) =>
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + ahead, 1);
  const startMonth = new Date(
    Math.max(monthOf(asOfDate, 1), monthOf(loan.startDate, 0)),
  );
  const amount = scenario.extraMonthlyPrincipal;
  for (let m = 0; m < loan.termMonths; m++) {
    whatIfExtras.push({
      loanId: loan.id,
      date: addMonths(startMonth, m),
      amount,
    });
  }
  const oneTime = scenario.extraOneTimePayment;
  if (oneTime)
    whatIfExtras.push({ loanId: loan.id, date: startMonth, amount: oneTime });

  const schedule = rowsBefore(buildAmortization(loan, whatIfExtras, live), end);
  const totalInterestLife = sumBy(schedule, (e) => e.interest);
  const lastEntry = schedule[schedule.length - 1];

  return {
    payoffDate: lastEntry?.date ?? loan.startDate,
    totalInterestLife: roundToCents(totalInterestLife),
    totalMonths: schedule.length,
  };
}

/**
 * Month-by-month schedule: fixed P&I, same-month extras summed and capped at the balance left
 * after base principal; month `termMonths` pays what is left. A row's payment is what it paid.
 * Stops below $0.005 so float dust can't add a final month. With a lender's balance, the
 * payments due after its day run from it, the first one taking any extra made since that day;
 * the ones before stay as scheduled.
 */
function buildAmortization(
  loan: MortgageLoanInput,
  extraPayments: MortgageExtraPayment[],
  live?: LiveBalance,
): AmortizationEntry[] {
  let balance = loan.originalBalance;
  let fromLive = false;
  const schedule: AmortizationEntry[] = [];

  for (let m = 1; m <= loan.termMonths; m++) {
    const paymentDate = addMonths(loan.startDate, m - 1);
    const firstFromLive = !!live && !fromLive && paymentDate > live.asOf;
    if (firstFromLive) {
      balance = live.balance;
      fromLive = true;
    }
    if (balance <= AMORTIZATION_BALANCE_TOLERANCE) {
      // The schedule can run out before a lender who is still owed money.
      if (!live || fromLive) break;
      continue;
    }
    const isPaidWith = (ep: MortgageExtraPayment) =>
      (isSameMonth(ep.date, paymentDate) ||
        (firstFromLive && ep.date < paymentDate)) &&
      (!live || ep.date > live.asOf === fromLive);

    const interest = monthlyInterest(balance, loan.interestRate);
    // P&I less interest, capped at the balance; the last payment clears it.
    const basePrincipal =
      m === loan.termMonths
        ? balance
        : Math.min(roundToCents(loan.monthlyPI - interest), balance);

    const extraForMonth = sumBy(
      extraPayments.filter((ep) => isPaidWith(ep) && ep.amount > 0),
      (ep) => ep.amount,
    );
    // Extra principal can't exceed what's left after base principal
    const extraPrincipal = Math.min(
      roundToCents(extraForMonth),
      roundToCents(balance - basePrincipal),
    );
    const totalPrincipal = basePrincipal + extraPrincipal;

    balance = roundToCents(Math.max(0, balance - totalPrincipal));

    schedule.push({
      month: m,
      date: paymentDate,
      payment: roundToCents(interest + totalPrincipal),
      principal: roundToCents(totalPrincipal),
      interest,
      extraPayment: roundToCents(extraPrincipal),
      balance,
    });
  }

  return schedule;
}
