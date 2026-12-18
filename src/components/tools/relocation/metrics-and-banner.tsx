"use client";

/** Key metrics cards + recommendation banner + warnings for the Relocation
 *  calculator. Stateless — reads only from the `result` and `engineResult` props.
 */

import { HelpTip } from "@/components/ui/help-tip";
import {
  formatCurrency,
  formatPercent,
  maskAmountsInText,
} from "@/lib/utils/format";
import { relocationReasonKey } from "@/lib/config/relocation-reasons";
import { relocationReasonText } from "@/lib/config/display-labels/relocation";
import { fiTargetNeed } from "@/lib/pure/net-worth/fi-target";
import { RELOCATION_COVERED_ARM } from "@/lib/config/display-labels";
import type { RelocationEngineResult, RelocationResult } from "./types";

type Props = {
  result: RelocationResult;
  /** Engine-backed retirement projection result.
   *  undefined = still loading; null = error or no retirement settings. */
  engineResult?: RelocationEngineResult | null;
  moveYear: number | null;
};

/** The banner's notes: the card's and the projection's reasons worded, each fact once, then the
 *  other notes, each once. */
function bannerNotes(
  r: RelocationResult,
  engineResult: RelocationEngineResult | null | undefined,
): { key: string; text: string }[] {
  const reasons = new Map(
    r.reasons
      .concat(engineResult?.reasons ?? [])
      .map((reason) => [relocationReasonKey(reason), reason] as const),
  );
  const notes = new Set(r.warnings.concat(engineResult?.notes ?? []));
  return [
    ...[...reasons].map(([key, reason]) => ({
      key,
      text: relocationReasonText(reason),
    })),
    ...[...notes].map((note) => ({ key: note, text: note })),
  ];
}

export function RelocationMetricsAndBanner({
  result: r,
  engineResult,
  moveYear,
}: Props) {
  // Use both FI targets from the engine or both from the calculator, never
  // one of each (that would subtract two different formulas).
  const targets = engineResult ?? r;
  const relocFiTarget = targets.relocationFiTarget;
  const currentFiTargetForDelta = targets.currentFiTarget;
  const additionalNestEggNeeded =
    fiTargetNeed(relocFiTarget) - fiTargetNeed(currentFiTargetForDelta);

  const blended = moveYear === null ? null : engineResult?.blended;
  const warnings = bannerNotes(r, engineResult);

  return (
    <>
      {/* Key metrics */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="bg-surface-sunken rounded-lg p-3">
          <div className="text-muted text-xs uppercase">
            Monthly Delta
            <HelpTip text="How much more (or less) you'd spend each month after relocating" />
          </div>
          <div
            className={`text-lg font-bold ${r.monthlyExpenseDelta > 0 ? "text-red-600" : r.monthlyExpenseDelta < 0 ? "text-green-600" : ""}`}
          >
            {r.monthlyExpenseDelta > 0 ? "+" : ""}
            {formatCurrency(r.monthlyExpenseDelta)}
          </div>
          <div className="text-faint text-xs">
            {r.percentExpenseIncrease > 0 ? "+" : ""}
            {formatPercent(r.percentExpenseIncrease, 1)}{" "}
            {r.percentExpenseIncrease > 0
              ? "increase"
              : r.percentExpenseIncrease < 0
                ? "decrease"
                : ""}
          </div>
        </div>

        <NestEggCard
          additionalNestEggNeeded={additionalNestEggNeeded}
          currentFiTargetForDelta={currentFiTargetForDelta}
          relocFiTarget={relocFiTarget}
        />

        <div className="bg-surface-sunken rounded-lg p-3">
          <div className="text-muted text-xs uppercase">
            Left Over After Spending
            <HelpTip text="Salary minus spending, as a share of salary, before and after relocating. Not a savings rate: contributions aren't counted." />
          </div>
          <div
            className={`text-lg font-bold ${r.savingsRateDrop > 0 ? "text-red-600" : "text-green-600"}`}
          >
            {r.savingsRateDrop > 0 ? "−" : "+"}
            {formatPercent(Math.abs(r.savingsRateDrop))}
          </div>
          <div className="text-faint text-xs">
            {formatPercent(r.currentSavingsRate)} →{" "}
            {formatPercent(r.relocationSavingsRate)}
          </div>
        </div>

        {blended && engineResult ? (
          <div className="bg-surface-sunken rounded-lg p-3">
            <div className="text-muted text-xs uppercase">
              Balance at Retirement (Move {moveYear})
              <HelpTip text="Projected portfolio balance at your configured retirement age on the blended path: current budget until the move year, then relocation budget." />
            </div>
            <div
              className={`text-lg font-bold ${
                blended.balanceAtRetirement <
                engineResult.currentBalanceAtRetirement
                  ? "text-red-600"
                  : "text-green-600"
              }`}
            >
              {blended.balanceAtRetirement >=
              engineResult.currentBalanceAtRetirement
                ? "+"
                : ""}
              {formatCurrency(
                blended.balanceAtRetirement -
                  engineResult.currentBalanceAtRetirement,
              )}
            </div>
            <div className="text-faint text-xs">
              {formatCurrency(engineResult.currentBalanceAtRetirement)} →{" "}
              {formatCurrency(blended.balanceAtRetirement)}
            </div>
          </div>
        ) : (
          <div className="bg-surface-sunken rounded-lg p-3">
            <div className="text-muted text-xs uppercase">
              Portfolio at Retirement
              <HelpTip text="Projected portfolio balance at your configured retirement age under each budget scenario" />
            </div>
            {engineResult === undefined ? (
              <div className="bg-surface-elevated mt-1 h-7 w-24 animate-pulse rounded" />
            ) : engineResult === null ? (
              <div className="text-muted text-lg font-bold">—</div>
            ) : (
              <>
                <div
                  className={`text-lg font-bold ${engineResult.relocationBalanceAtRetirement < engineResult.currentBalanceAtRetirement ? "text-red-600" : "text-green-600"}`}
                >
                  {engineResult.relocationBalanceAtRetirement >=
                  engineResult.currentBalanceAtRetirement
                    ? "+"
                    : ""}
                  {formatCurrency(
                    engineResult.relocationBalanceAtRetirement -
                      engineResult.currentBalanceAtRetirement,
                  )}
                </div>
                <div className="text-faint text-xs">
                  {formatCurrency(engineResult.currentBalanceAtRetirement)} →{" "}
                  {formatCurrency(engineResult.relocationBalanceAtRetirement)}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {blended && engineResult ? (
        <BlendedBanner
          result={r}
          engineResult={engineResult}
          blended={blended}
          moveYear={moveYear!}
        />
      ) : (
        <RecommendationBanner result={r} engineResult={engineResult} />
      )}

      {blended && engineResult && (
        <EarliestViableHint engineResult={engineResult} />
      )}

      {warnings.length > 0 && (
        <div className="space-y-1">
          {warnings.map(({ key, text }) => (
            <div
              key={key}
              className="rounded bg-amber-50 p-2 text-xs text-amber-600"
            >
              {maskAmountsInText(text)}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Blended path banner (moveYear set)
// ---------------------------------------------------------------------------

function BlendedBanner({
  result: r,
  engineResult,
  blended,
  moveYear,
}: {
  result: RelocationResult;
  engineResult: RelocationEngineResult;
  blended: NonNullable<RelocationEngineResult["blended"]>;
  moveYear: number;
}) {
  const blendedBalance = blended.balanceAtRetirement;

  if (blended.succeeds) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
        <span className="font-semibold text-green-800">
          Move in {moveYear} works:
        </span>{" "}
        <span className="text-green-700">
          Switching to the relocation budget in {moveYear} leaves you with{" "}
          <strong>{formatCurrency(blendedBalance)}</strong> at age{" "}
          {r.retirementAge} — your portfolio sustains retirement on the
          relocation budget.
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <span className="font-semibold text-amber-800">
        Move in {moveYear} falls short:
      </span>{" "}
      <span className="text-amber-700">
        Switching to the relocation budget in {moveYear} does not sustain
        retirement by age {r.retirementAge}.
        {engineResult.earliestRelocateYear != null &&
        engineResult.earliestRelocateYear > moveYear
          ? ` The earliest viable move year is ${engineResult.earliestRelocateYear}.`
          : " Consider reducing relocation expenses or increasing contributions."}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Original recommendation banner (no moveYear)
// ---------------------------------------------------------------------------

function RecommendationBanner({
  result: r,
  engineResult,
}: {
  result: RelocationResult;
  engineResult?: RelocationEngineResult | null;
}) {
  if (engineResult === undefined) {
    return (
      <div className="bg-surface-sunken border-subtle h-12 animate-pulse rounded-lg border p-3" />
    );
  }
  if (engineResult === null) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
        <span className="font-semibold text-amber-800">Note:</span>{" "}
        <span className="text-amber-700">
          Retirement settings are required to project portfolio outcomes.
          Configure your retirement age and settings to see the full analysis.
        </span>
      </div>
    );
  }
  if (engineResult.isViableNow) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
        <span className="font-semibold text-green-800">Ready to relocate:</span>{" "}
        <span className="text-green-700">
          With your current portfolio of{" "}
          <strong>
            {formatCurrency(engineResult.recommendedPortfolioToRelocate)}
          </strong>{" "}
          and the relocation budget, you are projected to retire comfortably at
          age {r.retirementAge}.
        </span>
      </div>
    );
  }
  if (engineResult.earliestRelocateAge !== null) {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
        <span className="font-semibold text-blue-800">Recommendation:</span>{" "}
        <span className="text-blue-700">
          Save until age <strong>{engineResult.earliestRelocateAge}</strong>{" "}
          (around {engineResult.earliestRelocateYear}) — at that point your
          portfolio of{" "}
          <strong>
            {formatCurrency(engineResult.recommendedPortfolioToRelocate)}
          </strong>{" "}
          can sustain retirement at age {r.retirementAge} on the relocation
          budget.
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <span className="font-semibold text-amber-800">Warning:</span>{" "}
      <span className="text-amber-700">
        With the relocation budget, the portfolio may not sustain retirement by
        age {r.retirementAge}. Consider reducing expenses, increasing
        contributions, or adjusting your timeline.
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Earliest viable hint (secondary, shown below blended banner)
// ---------------------------------------------------------------------------

function EarliestViableHint({
  engineResult,
}: {
  engineResult: RelocationEngineResult;
}) {
  if (engineResult.earliestRelocateYear === null) return null;
  return (
    <div className="text-faint text-xs">
      Earliest viable move year:{" "}
      <span className="text-secondary font-medium">
        {engineResult.earliestRelocateYear}
      </span>{" "}
      — portfolio of{" "}
      {formatCurrency(engineResult.recommendedPortfolioToRelocate)} sustains
      retirement on the relocation budget.
    </div>
  );
}

type NestEggCardProps = {
  additionalNestEggNeeded: number;
  currentFiTargetForDelta: number | null;
  relocFiTarget: number | null;
};
const targetText = (t: number | null) =>
  t === null ? RELOCATION_COVERED_ARM.target : formatCurrency(t);
function NestEggCard({
  additionalNestEggNeeded,
  currentFiTargetForDelta,
  relocFiTarget,
}: NestEggCardProps) {
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="text-muted text-xs uppercase">
        Additional Nest Egg Needed
        <HelpTip text="Extra savings required to maintain the same retirement readiness with higher expenses" />
      </div>
      <div
        className={`text-lg font-bold ${additionalNestEggNeeded > 0 ? "text-red-600" : "text-green-600"}`}
      >
        {additionalNestEggNeeded > 0 ? "+" : ""}
        {formatCurrency(additionalNestEggNeeded)}
      </div>
      <div className="text-faint text-xs">
        Target: {targetText(currentFiTargetForDelta)} →{" "}
        {targetText(relocFiTarget)}
      </div>
      {(currentFiTargetForDelta === null || relocFiTarget === null) && (
        <div className="text-faint mt-1 text-xs">
          {RELOCATION_COVERED_ARM.note}
        </div>
      )}
    </div>
  );
}
