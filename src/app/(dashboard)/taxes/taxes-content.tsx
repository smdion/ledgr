"use client";

/** Taxes page body: the year's tax line by line, then the Roth IRA check. */
import { FocusTarget } from "@/components/ui/focus-target";
import { PageHeader } from "@/components/ui/page-header";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { CardQueryBoundary, queryPending } from "@/components/dashboard/utils";
import { useTaxesPageSummary } from "@/lib/hooks/use-household-income-summary";
import { TaxBreakdown } from "@/components/taxes/tax-breakdown";
import { RothIraSection } from "@/components/taxes/roth-ira-section";
import { FilingStatusRow } from "@/components/taxes/filing-status-row";
import { FilingStatusConfirm } from "@/components/taxes/filing-status-confirm";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { RETURN_NOT_COVERED } from "@/lib/config/plan-exclusions";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import Link from "next/link";
import { LINK_CLASS } from "@/components/ui/settings-link";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";

export function TaxesContent() {
  const summary = useTaxesPageSummary();
  const { data } = summary;
  const payLink = data?.lacksSalaryProfile
    ? EMPTY_PAGE_LINKS.salaryProfile
    : EMPTY_PAGE_LINKS.job;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Taxes this year"
        subtitle="This year's tax on salary and bonus, and whether you can contribute to a Roth IRA directly"
      />
      <StoredDataNotes notes={data?.unknownTypeNotes ?? []} />
      <FilingStatusConfirm />
      {/* In every view: the Dashboard's Projected tax is a different figure. */}
      <p className="text-caption text-faint -mt-2">{VIEW_NOTES.yearTax}</p>
      {data && data.taxYear !== data.defaultTaxYear && (
        <p className="text-xs font-medium text-amber-600">
          Showing {data.taxYear}&apos;s pay and tax, the tax year picked on the
          Paycheck page. Pick {data.defaultTaxYear} there to go back.
        </p>
      )}
      {queryPending(summary) || !data ? (
        <CardQueryBoundary title="Taxes this year" query={summary} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <TaxBreakdown data={data} />
          {!data.householdTax && (
            <Card title="Filing Status" titleAs="h2">
              {data.returnNotCovered ? (
                <Callout tone="warn" role="note" className="mb-2">
                  {RETURN_NOT_COVERED[data.returnNotCovered]}
                </Callout>
              ) : (
                <p className="text-faint mb-2 text-xs">
                  {data.lacksSalaryProfile
                    ? "No Salary Profile is active"
                    : "No one has a paycheck set up"}
                  , so there&apos;s no tax for this year to show. The filing
                  status still sets the retirement projection&apos;s brackets.{" "}
                  <Link href={payLink.href} className={LINK_CLASS}>
                    {payLink.label}
                  </Link>
                </p>
              )}
              <FilingStatusRow
                status={data.filingStatus}
                source={data.filingStatusSource}
              />
            </Card>
          )}
          {data.householdTax && (
            <FocusTarget topic="rothIra">
              <RothIraSection summary={summary} />
            </FocusTarget>
          )}
        </div>
      )}
    </div>
  );
}
