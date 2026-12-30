/** Expandable section below the projection table showing contribution specs, methodology links, and engine validation evidence. */
import {
  assessPlan,
  describePlanFailure,
} from "@/lib/pure/retirement/plan-outcome";
import React from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { METHODOLOGY_TIPS } from "@/lib/config/display-labels/projection-table-help";
import {
  STATUS_COLORS,
  accountColor,
  taxTypeTextColor,
} from "@/lib/utils/colors";
import {
  formatCurrency,
  formatPercent,
  maskAmountsInText,
} from "@/lib/utils/format";
import {
  type AccountCategory,
  getAccountTypeConfig,
  getDefaultDecumulationOrder,
  ACCOUNT_TYPE_CONFIG,
} from "@/lib/config/account-types";
import { runningRoutingMode } from "@/lib/config/withdrawal-routing";
import { portfolioTaxTypeOf } from "@/lib/config/tax-treatment-buckets";
import { taxTypeLabel } from "@/lib/config/display-labels";
import type { ProjectionState } from "../projection-table-types";
import { specsShown } from "./parts-shown.model";

type ContributionMethodologyProps = {
  state: ProjectionState;
};

export function ContributionMethodologySection({
  state,
}: ContributionMethodologyProps) {
  // Check `state.result` before destructuring: TS narrows engineSettings only through the object.
  if (!state.result) return null;

  const {
    showModels,
    setShowModels,
    setShowValidation,
    setShowAccumMethodology,
    setShowDecumMethodology,
    engineSettings,
    budgetProfileSummaries: _budgetProfileSummaries,
    result,
  } = state;
  const routingMode = runningRoutingMode(engineSettings.withdrawalRoutingMode);
  const waterfallOrder =
    engineSettings.withdrawalOrder ?? getDefaultDecumulationOrder();

  return (
    <>
      <div className="@container">
        <button
          type="button"
          onClick={() => setShowModels(!showModels)}
          className="text-label text-faint hover:text-secondary mb-2 flex items-center gap-1.5 font-medium tracking-wide uppercase transition-colors"
        >
          How contributions &amp; distributions are projected
          <svg
            aria-hidden="true"
            className={`h-3.5 w-3.5 transition-transform ${showModels ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </button>
        {showModels && (
          <div className="grid grid-cols-1 gap-3 @4xl:grid-cols-2">
            <ContributionsCard state={state} result={result} />

            {/* Methodology Links */}
            <div className="space-y-3">
              <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3 text-xs">
                <h5 className="text-secondary mb-1.5 font-medium uppercase">
                  Accumulation Engine
                  <HelpTip text={METHODOLOGY_TIPS.accumulation} />
                </h5>
                <p className="text-muted mb-2">
                  Routes contributions across 401k, IRA, HSA, and brokerage
                  using waterfall, percentage, or per-account specs. Handles IRS
                  limit growth, catch-up contributions (SECURE 2.0), employer
                  matches, Roth/Traditional splits, and overflow to brokerage.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAccumMethodology(true)}
                  className="font-medium text-blue-600 underline hover:text-blue-700"
                >
                  Full methodology &rarr;
                </button>
              </div>
              <div className="rounded-lg border border-amber-100 bg-amber-50/50 p-3 text-xs">
                <h5 className="text-secondary mb-1.5 font-medium uppercase">
                  Decumulation Engine
                  <HelpTip text={METHODOLOGY_TIPS.decumulation} />
                </h5>
                <p className="text-muted mb-2">
                  Computes annual need (budget × inflation &minus; Social
                  Security from each person&apos;s start age), grosses up for
                  taxes, and routes withdrawals via{" "}
                  {routingMode === "bracket_filling"
                    ? "bracket filling (Traditional to bracket cap, then whichever of Roth or Brokerage is cheaper that year, HSA last)"
                    : routingMode === "waterfall"
                      ? `waterfall (${waterfallOrder.map((c) => getAccountTypeConfig(c).displayLabel).join(" →")})`
                      : "percentage split"}
                  . Enforces required withdrawals, optional Roth conversions, 8
                  dynamic spending strategies (Morningstar), and Medicare
                  surcharge cliff awareness.
                </p>
                <button
                  type="button"
                  onClick={() => setShowDecumMethodology(true)}
                  className={`font-medium underline hover:text-amber-700 ${STATUS_COLORS.amber.text}`}
                >
                  Full methodology &rarr;
                </button>
                {renderPlanFailure(result, state.yearText)}
              </div>
              <div className="rounded-lg border border-green-100 bg-green-50/50 p-3 text-xs">
                <h5 className="text-secondary mb-1.5 font-medium uppercase">
                  Why Trust These Numbers?
                </h5>
                <p className="text-muted mb-2">
                  Calibrated against the Trinity Study, cFIREsim backtesting,
                  the IRS&apos;s published tax tables, and institutional asset
                  data. Backed by thousands of automated tests, including
                  mathematical invariants checked against random inputs.
                </p>
                <button
                  type="button"
                  onClick={() => setShowValidation(true)}
                  className={`font-medium underline hover:text-green-800 ${STATUS_COLORS.green.text}`}
                >
                  Full validation evidence &rarr;
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Warnings */}
      {result.warnings.length > 0 && (
        <div className="space-y-1">
          {result.warnings.map((w) => (
            <div
              key={w}
              className={`rounded bg-amber-50 px-3 py-1.5 text-xs ${STATUS_COLORS.amber.text}`}
            >
              {maskAmountsInText(w)}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** "How contributions are projected": each contribution spec, then each
 *  active account no contribution pays, both under the person filter. */
function ContributionsCard({
  state,
  result,
}: {
  state: ProjectionState;
  result: NonNullable<ProjectionState["result"]>;
}) {
  const {
    personFilter,
    isPersonFiltered,
    personFilterName,
    realDefaults,
    contribSpecs: specs,
    accountsWithoutContributions: accounts,
    deflate,
  } = state;
  if (!specs?.length && !accounts?.length) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-blue-100 bg-blue-50/50 p-3 text-xs">
      <h5 className="text-secondary mb-2 font-medium uppercase">
        How {isPersonFiltered ? `${personFilterName}'s` : ""} Contributions Are
        Projected
        <HelpTip
          text={
            isPersonFiltered
              ? `The contribution settings that pay ${personFilterName}'s own accounts, whoever set them up; joint accounts show with no person chosen. Only accounts that fund retirement are listed. Portfolio accounts are left out.`
              : "Your contribution settings, for accounts that fund retirement. Active accounts with no contributions are listed too. Portfolio accounts are left out."
          }
        />
      </h5>
      <table className="text-muted w-full">
        <thead>
          <tr className="text-caption text-faint uppercase">
            <th className="pb-1 text-left font-medium">Account</th>
            <th className="pb-1 text-left font-medium">Tax Type</th>
            <th className="pb-1 text-right font-medium">Amount</th>
            <th className="pb-1 text-right font-medium">Match</th>
            <th className="pb-1 pl-2 text-left font-medium">Scaling</th>
          </tr>
        </thead>
        <tbody>
          {specsShown(specs ?? [], personFilter).map((spec) => {
            const bucket =
              portfolioTaxTypeOf(spec.taxTreatment) ?? spec.taxTreatment;
            return (
              <tr
                key={`${spec.category}-${spec.taxTreatment}-${spec.personId ?? spec.ownerName}`}
                className="border-t border-blue-100/60"
              >
                <AccountCell
                  color={accountColor(spec.category)}
                  name={spec.accountDisplayName ?? spec.name}
                />
                <td
                  className={`text-caption py-1 whitespace-nowrap ${taxTypeTextColor(bucket)}`}
                >
                  {spec.taxTypeText}
                </td>
                <td className="py-1 text-right whitespace-nowrap">
                  {spec.method === "percent_of_salary"
                    ? `${formatPercent(spec.value, 1)} of salary`
                    : `${formatCurrency(spec.baseAnnual)}/yr`}
                </td>
                <td className="py-1 text-right whitespace-nowrap text-emerald-700">
                  {(spec.matchAnnual ?? 0) > 0 ? (
                    `+${formatCurrency(spec.matchAnnual!)}`
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="text-faint py-1 pl-2 whitespace-nowrap">
                  {specScalingLabel(spec)}
                </td>
              </tr>
            );
          })}
          {specsShown(accounts ?? [], personFilter).map((account) => (
            <tr
              key={`account-${account.performanceAccountId}`}
              className="border-t border-blue-100/60"
            >
              <AccountCell
                color={accountColor(account.category)}
                name={account.accountDisplayName}
              />
              <td
                className={`text-caption py-1 whitespace-nowrap ${account.taxType ? taxTypeTextColor(account.taxType) : ""}`}
              >
                {account.taxType ? taxTypeLabel(account.taxType) : ""}
              </td>
              <td className="text-faint py-1 text-right whitespace-nowrap">
                No contributions
              </td>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      {realDefaults && renderMatchNote(realDefaults)}
      {result.firstOverflowYear && (
        <div
          className={`mt-1.5 border-t border-blue-100 pt-1.5 font-medium ${STATUS_COLORS.amber.text}`}
        >
          Saving doesn&apos;t fit its own accounts from{" "}
          {result.firstOverflowYear} —{" "}
          {formatCurrency(
            deflate(result.firstOverflowAmount ?? 0, result.firstOverflowYear),
          )}
          /yr overflows to brokerage
        </div>
      )}
    </div>
  );
}

/** A contributions-table row's account cell: its type's dot (`accountColor`)
 *  and its name. */
function AccountCell({ color, name }: { color: string; name: string }) {
  return (
    <td className="py-1 pr-2">
      <div className="flex items-center gap-1.5">
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${color}`} />
        <span className="font-medium">{name}</span>
      </div>
    </td>
  );
}

/** How a contribution spec grows, as the engine grows it (`growth`): with salary (under an IRS
 *  cap where its type has one), with IRS limits, or fixed. */
function specScalingLabel(
  spec: NonNullable<ProjectionState["contribSpecs"]>[number],
) {
  const hasIrsLimit =
    spec.category in ACCOUNT_TYPE_CONFIG &&
    ACCOUNT_TYPE_CONFIG[spec.category as AccountCategory].hasIrsLimit;
  if (spec.growth === "pay")
    return hasIrsLimit ? "Salary + IRS cap" : "Scales w/ salary";
  if (spec.growth === "irs_limits") return "Scales w/ IRS limits";
  return "Fixed";
}

/** The employer-match note under the specs table, when any match exists. */
function renderMatchNote(
  realDefaults: NonNullable<ProjectionState["realDefaults"]>,
) {
  const totalMatch = Object.values(realDefaults.employerMatchByCategory).reduce(
    (s: number, v: number) => s + v,
    0,
  );
  if (totalMatch <= 0) return null;
  return (
    <div className="text-caption text-faint mt-2 border-t border-blue-100 pt-1.5">
      Match grows with salary. Look for{" "}
      <span className={`font-bold ${STATUS_COLORS.green.text}`}>+m</span> in the
      table and hover for breakdown.
    </div>
  );
}

/** The plan's failure line, when the plan runs out. */
function renderPlanFailure(
  result: NonNullable<ProjectionState["result"]>,
  yearText: ProjectionState["yearText"],
) {
  const outcome = assessPlan(result);
  return outcome.succeeded ? null : (
    <div
      className={`mt-2 border-t border-amber-100 pt-1.5 font-medium ${STATUS_COLORS.red.text}`}
    >
      The projection {describePlanFailure(outcome, yearText)}
    </div>
  );
}
