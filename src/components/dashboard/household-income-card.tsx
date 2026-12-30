"use client";

import React, { memo } from "react";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Card, Metric } from "@/components/ui/card";
import { currencyOrDash, formatCurrency } from "@/lib/utils/format";
import { useScenario } from "@/lib/context/scenario-context";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import type { Income } from "@/lib/pure/household/income-by-view";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { CardQueryBoundary, queryPending } from "./utils";
import { TaxesSummary } from "./taxes-summary";
import { useHouseholdIncomeSummary } from "@/lib/hooks/use-household-income-summary";
import { RothIraLine } from "@/components/taxes/roth-ira-line";

type PersonPay = RouterOutputs["paycheck"]["computeSummary"]["people"][number];

/** The formula bonus, when a set bonus is in use and differs from it. */
function formulaBonusIfDifferent(d: PersonPay): number | null {
  if (!d.paycheck || !("fullFormulaBonusEstimate" in d)) return null;
  if (d.resolvedBonusTerms.bonusOverride === null) return null;
  const formula = d.fullFormulaBonusEstimate.bonusGross;
  return Math.abs(formula - d.paycheck.bonusEstimate.bonusGross) >= 1
    ? formula
    : null;
}

/** The bonus line of a person's pay in a view. Year to date also names one still to come, which
 *  its total leaves out. */
function shownBonus(
  income: Record<ViewMode, Income>,
  viewMode: ViewMode,
): { gross: number; net: number; status?: "paid" | "pending" } | null {
  const inView = income[viewMode];
  const isPending = viewMode === "ytd" && inView.bonusGross === 0;
  const { bonusGross, bonusNet } = isPending ? income.projected : inView;
  if (bonusGross === 0) return null;
  const amounts = { gross: bonusGross, net: bonusNet };
  return viewMode === "ytd"
    ? { ...amounts, status: isPending ? "pending" : "paid" }
    : amounts;
}

// Same words as the header's View buttons.
const VIEW_WORDS: Record<ViewMode, { pay: string; net: string }> = {
  projected: { pay: "Projected", net: "annual" },
  blended: { pay: "Year-end estimate", net: "year-end est." },
  ytd: { pay: "Year to date", net: "YTD" },
};

function HouseholdIncomeCardImpl() {
  const { viewMode } = useScenario();
  const { data: contributionProfiles } =
    trpc.contributionProfile.list.useQuery();
  const summary = useHouseholdIncomeSummary();
  const { data, contributionProfileId: activeContributionProfileId } = summary;
  if (queryPending(summary))
    return <CardQueryBoundary title="Household Income" query={summary} />;

  const activeProfileName =
    activeContributionProfileId != null
      ? (contributionProfiles?.find((p) => p.id === activeContributionProfileId)
          ?.name ?? null)
      : null;

  // Everyone paid in the view: someone between jobs has only their ended job's pay.
  const people = (data?.people ?? []).flatMap((d) =>
    d.income && (d.paycheck || d.income[viewMode].gross > 0)
      ? [{ d, income: d.income }]
      : [],
  );
  // With nobody's pay entered both totals are missing, not $0.
  const total = data?.householdIncomeViews?.[viewMode] ?? null;
  const words = VIEW_WORDS[viewMode];

  return (
    <Card
      title="Household Income"
      subtitle={activeProfileName ? `Profile: ${activeProfileName}` : undefined}
      href="/paycheck"
    >
      <Metric
        value={currencyOrDash(total && total.gross)}
        label={`${words.pay} (salary + bonus${(data?.householdIncome?.otherCashPay ?? 0) > 0 ? " + other pay" : ""})`}
      />
      <StoredDataNotes notes={data?.unknownTypeNotes ?? []} />
      <div className="mt-3">
        <table className="w-full text-sm">
          <tbody>
            {people.map(({ d, income }) => {
              const bonus = shownBonus(income, viewMode);
              const formulaBonus = formulaBonusIfDifferent(d);
              const { gross, bonusGross } = income[viewMode];
              return (
                <React.Fragment key={d.person.id}>
                  <tr>
                    <td className="text-muted w-24 py-0.5">{d.person.name}</td>
                    <td className="text-primary py-0.5 text-right font-medium tabular-nums">
                      {formatCurrency(gross - bonusGross)}
                    </td>
                  </tr>
                  {bonus && (
                    <tr>
                      <td className="text-faint pb-1 pl-2 text-xs">
                        Bonus
                        {bonus.status && (
                          <span className="ml-1">({bonus.status})</span>
                        )}
                      </td>
                      <td className="text-faint pb-1 text-right text-xs tabular-nums">
                        {formatCurrency(bonus.gross)} gross /{" "}
                        {formatCurrency(bonus.net)} net
                      </td>
                    </tr>
                  )}
                  {formulaBonus !== null && (
                    <tr>
                      <td
                        colSpan={2}
                        className="text-faint pb-1 pl-2 text-right text-xs"
                      >
                        Formula target {formatCurrency(formulaBonus)}; using
                        your set bonus
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="border-subtle text-faint mt-2 space-y-0.5 border-t pt-2 text-xs">
        <div className="flex justify-between">
          <span>Net {words.net} (after tax + deductions)</span>
          <span>{currencyOrDash(total && total.net)}</span>
        </div>
        <div className="flex justify-between">
          <span>Per-period take-home</span>
          <span>
            {people
              .flatMap(({ d }) => d.paycheck ?? [])
              .map((p) => formatCurrency(p.netPay))
              .join(" /")}
          </span>
        </div>
        {data?.householdTax && (
          <RothIraLine wageAgi={data.householdTax.agiBeforeIraDeduction} />
        )}
      </div>
      <TaxesSummary data={data} viewMode={viewMode} />
    </Card>
  );
}

export const HouseholdIncomeCard = memo(HouseholdIncomeCardImpl);
