"use client";

/**
 * Taxes page: this year's household tax line by line (calculateHouseholdTax on annual income),
 * withholding so far from the year schedule, and tax notes (e.g. Additional Medicare at filing).
 */
import { Card } from "@/components/ui/card";
import { ChildrenRow } from "@/components/taxes/children-row";
import { FilingStatusRow } from "@/components/taxes/filing-status-row";
import { OtherJobsNotes } from "@/components/taxes/other-jobs-note";
import { HelpTip } from "@/components/ui/help-tip";
import {
  STATE_TAX_NOT_COVERED,
  THIRD_ADULT_LEFT_OUT,
} from "@/lib/config/plan-exclusions";
import {
  formatCurrency,
  formatDate,
  formatPercent,
  maskAmountsInText,
} from "@/lib/utils/format";
import { householdWithheldSoFar } from "@/lib/pure/paycheck/year-schedule";
import type { RouterOutputs } from "@/lib/trpc";

type PaycheckSummary = RouterOutputs["paycheck"]["computeSummary"];

function Row({
  label,
  value,
  help,
  strong,
}: {
  label: string;
  value: string;
  help?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex justify-between">
      <span className="text-muted inline-flex items-center">
        {label}
        {help && <HelpTip text={help} />}
      </span>
      <span className={strong ? "text-primary font-semibold" : "text-primary"}>
        {value}
      </span>
    </div>
  );
}

export function TaxBreakdown({ data }: { data: PaycheckSummary }) {
  const income = data.householdIncome;
  const tax = data.householdTax;
  if (!income || !tax) return null;
  // Current jobs' checks so far plus jobs that ended this year.
  const withheld = householdWithheldSoFar(data.people);
  return (
    <Card
      title="Expected tax"
      titleAs="h2"
      subtitle={`Tax year ${data.taxYear}`}
      reading="paycheck"
    >
      <div className="space-y-1 text-sm">
        <Row
          label={
            income.otherCashPay > 0
              ? "Salary + bonus + other pay"
              : "Salary + bonus"
          }
          value={formatCurrency(income.gross)}
          help="Household annual income: salary plus your set bonus (the formula if none is set), plus any other pay on your checks."
        />
        {income.imputedIncome > 0 && (
          <Row
            label="Taxable benefits (not paid)"
            value={`+${formatCurrency(income.imputedIncome)}`}
            help="Benefits taxed as pay but never paid to you — e.g. group life insurance over $50k. They raise your taxable wages, not your take-home."
          />
        )}
        <Row
          label="Pre-tax money"
          value={`−${formatCurrency(income.preTaxFederal)}`}
          help="Pre-tax 401(k), payroll HSA and pre-tax deductions, including what the bonus check takes."
        />
        {income.hsaOutsidePayroll > 0 && (
          <Row
            label="HSA paid outside payroll"
            value={`−${formatCurrency(income.hsaOutsidePayroll)}`}
            help="HSA money you put in yourself, not through payroll: deducted above the line (Form 8889, Schedule 1 line 13)."
          />
        )}
        {tax.iraDeduction > 0 && (
          <Row
            label="Traditional IRA deduction"
            value={`−${formatCurrency(tax.iraDeduction)}`}
            help="Traditional IRA money you put in this year that you can deduct (Schedule 1 line 20). It shrinks as income rises when you or your spouse has a plan at work."
          />
        )}
        <Row label="AGI (wages)" value={formatCurrency(tax.wageAgi)} />
        <FilingStatusRow
          status={data.filingStatus}
          source={data.filingStatusSource}
        />
        <ChildrenRow birthYears={data.childBirthYears} />
        <Row label="Taxable income" value={formatCurrency(tax.taxableIncome)} />
        <div className="border-subtle my-2 border-t" />
        {tax.childTaxCredit > 0 && (
          <>
            <Row
              label="Income tax before credits"
              value={formatCurrency(tax.taxBeforeCredits)}
            />
            <Row
              label="Child tax credit"
              value={`−${formatCurrency(tax.childTaxCredit)}`}
              help="An amount for each child under 17 at the end of the year. It shrinks at high incomes. Ledgr stops it at $0 of tax: it doesn't count the part you can get back as a refund, or any other credit."
            />
          </>
        )}
        <Row
          label="Federal income tax"
          value={formatCurrency(tax.federalTax)}
        />
        <Row label="Social Security" value={formatCurrency(tax.ficaSS)} />
        <Row
          label="Medicare"
          value={formatCurrency(tax.ficaMedicare)}
          help={
            tax.additionalMedicare > 0
              ? `Includes ${formatCurrency(tax.additionalMedicare)} Additional Medicare Tax.`
              : undefined
          }
        />
        <Row label="Total" value={formatCurrency(tax.totalTax)} strong />
        <Row
          label="Effective · marginal"
          value={`${formatPercent(tax.effectiveRate, 1)} · ${formatPercent(tax.marginalRate, 1)}`}
          help="Effective: federal income tax ÷ AGI, the way your tax history is figured. Marginal: the bracket your top dollar is in."
        />
        <div className="border-subtle my-2 border-t" />
        <Row
          label="Withheld so far (federal + FICA)"
          value={formatCurrency(withheld.federal + withheld.fica)}
        />
        {data.people.flatMap((d) =>
          "yearPayNote" in d && d.yearPayNote
            ? [
                <p
                  key={`pay-${d.person.id}`}
                  className="text-faint pt-1 text-xs"
                >
                  {d.person.name}&apos;s job started{" "}
                  {formatDate(d.yearPayNote.startDate, "medium")}; pay before
                  then isn&apos;t counted — add the earlier job, with its end
                  date, under Historical → Jobs.
                </p>,
              ]
            : [],
        )}
        <OtherJobsNotes people={data.people} />
        {data.people.flatMap((d) =>
          "bonusNotCounted" in d
            ? d.bonusNotCounted.map((employer) => (
                <p
                  key={`bonus-${d.person.id}-${employer}`}
                  className="text-faint pt-1 text-xs"
                >
                  {d.person.name}&apos;s bonus from {employer} isn&apos;t
                  counted: the job ends this year and the bonus has no month, so
                  it may be paid after the last day. Give it a month in the
                  Salary Profile to count it.
                </p>
              ))
            : [],
        )}
        {tax.warnings.map((w) => (
          <p key={w} className="text-faint pt-1 text-xs">
            {maskAmountsInText(w)}
          </p>
        ))}
        {data.thirdAdultLeftOut && (
          <p className="text-faint pt-1 text-xs">{THIRD_ADULT_LEFT_OUT}</p>
        )}
        <p className="text-faint pt-1 text-xs">{STATE_TAX_NOT_COVERED}</p>
      </div>
    </Card>
  );
}
