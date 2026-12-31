/** The figures on Paycheck, Taxes and Contributions. */
import { anyShape, by, page, table, type Read } from "./figures";

export function paycheckFigures(read: Read) {
  const summary = read("paycheck.computeSummary");
  const income = summary?.householdIncome;
  const people = summary?.people.map((p) => anyShape(p)!);
  return page({
    ...table(people, (p) => p.person.name, {
      Salary: (p) => p.salary,
      "Gross a check": (p) => p.paycheck?.gross,
      "Taxable pay a check": (p) => p.paycheck?.federalTaxableGross,
      "Social Security wages a check": (p) => p.paycheck?.ficaWages,
      "Withholding a check": (p) => p.paycheck?.federalWithholding,
      "Social Security a check": (p) => p.paycheck?.ficaSS,
      "Medicare a check": (p) => p.paycheck?.ficaMedicare,
      "Deductions before tax a check": (p) =>
        by(
          p.paycheck?.preTaxDeductions,
          (d) => d.name,
          (d) => d.amount,
        ),
      "Deductions after tax a check": (p) =>
        by(
          p.paycheck?.postTaxDeductions,
          (d) => d.name,
          (d) => d.amount,
        ),
      "Take-home a check": (p) => p.paycheck?.netPay,
      Bonus: (p) => p.paycheck?.bonusEstimate?.bonusGross,
      "Bonus withholding": (p) =>
        p.paycheck?.bonusEstimate?.bonusFederalWithholding,
      "Bonus Social Security and Medicare": (p) =>
        p.paycheck?.bonusEstimate?.bonusFica,
      "Bonus contributions": (p) =>
        p.paycheck?.bonusEstimate?.bonusContributions,
      "Bonus take-home": (p) => p.paycheck?.bonusEstimate?.bonusNet,
      "Checks a year": (p) => p.paycheck?.periodsPerYear,
      "Checks so far": (p) => p.paycheck?.periodsElapsedYtd,
      "Bonus check: Social Security and Medicare": (p) =>
        by(
          p.paycheck?.yearSchedule.filter((c) => c.bonusGross > 0),
          (c) => c.periodNumber,
          (c) => c.bonusFica,
        ),
      "Each check: deductions before tax": (p) =>
        by(
          p.paycheck?.yearSchedule,
          (c) => c.periodNumber,
          (c) => c.preTaxDeductions,
        ),
      "Each check: deductions after tax": (p) =>
        by(
          p.paycheck?.yearSchedule,
          (c) => c.periodNumber,
          (c) => c.postTaxDeductions,
        ),
      "Each check: withholding": (p) =>
        by(
          p.paycheck?.yearSchedule,
          (c) => c.periodNumber,
          (c) => c.federalWithholding,
        ),
      "Each check: Social Security": (p) =>
        by(
          p.paycheck?.yearSchedule,
          (c) => c.periodNumber,
          (c) => c.ficaSS,
        ),
      "Each check: Medicare": (p) =>
        by(
          p.paycheck?.yearSchedule,
          (c) => c.periodNumber,
          (c) => c.ficaMedicare,
        ),
      "Each check: take-home": (p) =>
        by(
          p.paycheck?.yearSchedule,
          (c) => c.periodNumber,
          (c) => c.netPay,
        ),
      "The year: gross": (p) => p.years?.blended.gross,
      "The year: withholding": (p) => p.years?.blended.federal,
      "The year: Social Security": (p) => p.years?.blended.ficaSS,
      "The year: Medicare": (p) => p.years?.blended.ficaMedicare,
      "The year: deductions before tax": (p) => p.years?.blended.preTax,
      "The year: deductions after tax": (p) => p.years?.blended.postTax,
      "The year: take-home": (p) => p.years?.blended.net,
      "Projected: deductions before tax": (p) => p.years?.projected.preTax,
      "Projected: take-home": (p) => p.years?.projected.net,
      "So far: withholding": (p) => p.years?.ytd.federal,
      "So far: take-home": (p) => p.years?.ytd.net,
    }),
    "Projected federal tax": summary?.projectedTax?.federalTax,
    "Household gross": income?.gross,
    "Household bonus": income?.bonus,
    "Household take-home from regular checks": income?.netRegular,
    "Household take-home from bonuses": income?.netBonus,
  });
}

export function taxFigures(read: Read) {
  const summary = read("paycheck.computeSummary");
  const tax = summary?.householdTax;
  return page({
    "Deductions before tax": summary?.householdIncome?.preTaxFederal,
    "Federal wages": summary?.householdIncome?.federalWages,
    "Federal wages by person": by(
      summary?.people.map((p) => anyShape(p)!),
      (p) => p.person.name,
      (p) => p.earnings?.federalWages,
    ),
    "Social Security wages": summary?.householdIncome?.ficaWages,
    "Traditional IRA deduction": tax?.iraDeduction,
    "Adjusted gross income from wages": tax?.wageAgi,
    "Taxable income": tax?.taxableIncome,
    "Federal tax": tax?.federalTax,
    "Social Security": tax?.ficaSS,
    Medicare: tax?.ficaMedicare,
    "Additional Medicare": tax?.additionalMedicare,
    "Total tax": tax?.totalTax,
    "Effective rate": tax?.effectiveRate,
    "Marginal rate": tax?.marginalRate,
    "Federal tax withheld": summary?.householdIncome?.federalWithheld,
    "Roth IRA phase-out starts": summary?.rothIra?.phaseOut?.start,
    "Roth IRA phase-out ends": summary?.rothIra?.phaseOut?.end,
    "Roth IRA limit": by(
      summary?.rothIra?.people,
      (p) => p.name,
      (p) => p.iraLimit,
    ),
    "Investment income": read("investments.getRothIraInputs")?.investmentIncome
      .estimate,
  });
}

export function contributionFigures(read: Read) {
  const summary = read("contribution.computeSummary");
  const limits = summary?.limits;
  const accounts = [
    ...(summary?.people ?? []).flatMap((p) =>
      p.accountTypes.map((account) => ({ owner: p.person.name, account })),
    ),
    ...(summary?.jointAccountTypes ?? []).map((account) => ({
      owner: "Joint",
      account,
    })),
  ];
  const rate = read("projection.readings.getSavingsRate");
  const saved = read("investments.computeSavingsThisYear");
  return page({
    ...table(
      accounts,
      ({ owner, account }) =>
        `${owner}, ${account.accountType}, ${account.parentCategory}`,
      {
        Yours: ({ account }) => account.employeeContrib,
        "Employer match": ({ account }) => account.employerMatch,
        "Match available": ({ account }) => account.employerMatchAvailable,
        "Outside payroll": ({ account }) => account.nonPayrollContrib,
        "From the bonus": ({ account }) => account.bonusContrib,
        Total: ({ account }) => account.totalContrib,
        "By tax type": ({ account }) => account.taxSides.projected,
        "Yearly limit": ({ account }) => account.limit,
        "Over the limit": ({ account }) => account.overBy,
        "Limit used": ({ account }) => account.views.projected.fundingPct,
        "Room left": ({ account }) => account.views.projected.fundingMissing,
        "Percent of pay to reach the limit": ({ account }) =>
          account.views.projected.pctOfSalaryToMax,
        "Percent of pay for the full match": ({ account }) =>
          account.fullMatchPctOfSalary,
        "Total, blended view": ({ account }) =>
          account.views.blended.totalContrib,
        "Total, year-to-date view": ({ account }) =>
          account.views.ytd.totalContrib,
        "Prior-year room": ({ account }) => account.priorYear?.remaining,
      },
    ),
    ...table(summary?.people, (p) => p.person.name, {
      "Person's total with the match": (p) =>
        p.totals.views.projected.totalWithMatch,
      "Person's total without the match": (p) =>
        p.totals.views.projected.totalWithoutMatch,
    }),
    "Joint total": summary?.jointTotals.totalWithMatch,
    "Room for after-tax 401(k) money": by(
      summary?.afterTaxPlans,
      (plan) => plan.employer ?? "No employer",
      (plan) => plan.room,
    ),
    "401(k) limit": limits?.["401k_employee_limit"],
    "IRA limit": limits?.ira_limit,
    "Savings rate with the match": rate?.withMatch?.counted.rate,
    "Savings rate without the match": rate?.withoutMatch?.counted.rate,
    "Saved with the match": rate?.withMatch?.counted.total,
    "Saved without the match": rate?.withoutMatch?.counted.total,
    "Savings rate verdict": rate?.verdict.kind,
    ...table(saved?.accounts, (a) => a.label, {
      "Saved so far": (a) => a.saved,
      "Of it, estimated": (a) => a.estimated,
      "Planned for the year": (a) => a.planYear,
      "Expected at year end": (a) => a.yearEnd,
    }),
    "All accounts: saved so far": saved?.total.saved,
    "All accounts: of it, estimated": saved?.total.estimated,
    "All accounts: planned for the year": saved?.total.planYear,
    "All accounts: expected at year end": saved?.total.yearEnd,
  });
}
