"use client";

/** Key metrics cards + recommendation banner + warnings for the Relocation
 *  calculator. Stateless — reads only from the `result` and `engineResult` props.
 */

import { HelpTip } from "@/components/ui/help-tip";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatCurrency,
  formatPercent,
  maskAmountsInText,
} from "@/lib/utils/format";
import type { RelocationNote } from "@/lib/config/relocation-reasons";
import {
  MOVE_PROBLEM_TEXT,
  RELOCATION_METRIC_TIPS,
  RETIREMENT_SPENDS_ITS_BUDGET,
  relocationReasonText,
} from "@/lib/config/display-labels/relocation";
import { STATE_TAX_NOT_COVERED } from "@/lib/config/plan-exclusions";
import { fiTargetNeed } from "@/lib/pure/net-worth/fi-target";
import { gainLossTextColor, overUnderTextColor } from "@/lib/utils/colors";
import { RELOCATION_COVERED_ARM } from "@/lib/config/display-labels";
import type { RelocationEngineResult, RelocationResult } from "./types";

type Props = {
  result: RelocationResult;
  /** Engine-backed retirement projection result.
   *  undefined = still loading; null = error or no retirement settings. */
  engineResult?: RelocationEngineResult | null;
  moveYear: number | null;
};

/** The banner's notes worded, each sentence once: the card's and the projection's reasons, then
 *  their other notes. */
function bannerNotes(
  r: RelocationResult,
  engineResult: RelocationEngineResult | null | undefined,
): string[] {
  const notes: RelocationNote[] = [
    ...r.reasons,
    ...(engineResult?.reasons ?? []),
    ...r.warnings,
    ...(engineResult?.notes ?? []),
  ];
  return [
    ...new Set(
      notes.map((note) =>
        typeof note === "string" ? note : relocationReasonText(note),
      ),
    ),
  ];
}

export function RelocationMetricsAndBanner({
  result: r,
  engineResult,
  moveYear,
}: Props) {
  const blended = moveYear === null ? null : engineResult?.blended;
  const warnings = bannerNotes(r, engineResult);

  return (
    <>
      {/* Key metrics */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="bg-surface-sunken rounded-lg p-3">
          <div className="text-muted text-xs uppercase">
            Monthly Delta
            <HelpTip text={RELOCATION_METRIC_TIPS.monthlyDelta} />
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

        <NestEggCard result={r} engineResult={engineResult} />

        <div className="bg-surface-sunken rounded-lg p-3">
          <div className="text-muted text-xs uppercase">
            Left Over After Spending
            <HelpTip text={RELOCATION_METRIC_TIPS.leftOver} />
          </div>
          <div
            className={`text-lg font-bold ${overUnderTextColor(r.leftOverRateDrop, "good")}`}
          >
            {r.leftOverRateDrop > 0 ? "−" : "+"}
            {formatPercent(Math.abs(r.leftOverRateDrop))}
          </div>
          <div className="text-faint text-xs">
            {formatPercent(r.current.leftOverRate)} →{" "}
            {formatPercent(r.relocation.leftOverRate)}
          </div>
        </div>

        <BalanceCard engineResult={engineResult} />
      </div>
      <p className="text-faint text-xs">{RETIREMENT_SPENDS_ITS_BUDGET}</p>
      <p className="text-faint text-xs">{STATE_TAX_NOT_COVERED}</p>

      {blended && engineResult ? (
        <BlendedBanner
          engineResult={engineResult}
          blended={blended}
          moveYear={moveYear!}
        />
      ) : (
        <RecommendationBanner engineResult={engineResult} />
      )}

      {blended && engineResult && (
        <EarliestViableHint engineResult={engineResult} />
      )}

      {warnings.length > 0 && (
        <div className="space-y-1">
          {warnings.map((text) => (
            <div
              key={text}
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
  engineResult,
  blended,
  moveYear,
}: {
  engineResult: RelocationEngineResult;
  blended: NonNullable<RelocationEngineResult["blended"]>;
  moveYear: number;
}) {
  const blendedBalance = blended.balanceAtRetirement;

  if (blended.problem === null) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
        <span className="font-semibold text-green-800">
          Move in {moveYear} works:
        </span>{" "}
        <span className="text-green-700">
          {blended.rows.length > 0 ? (
            <>
              Switching to the relocation budget in {moveYear} leaves you with{" "}
              <strong>{formatCurrency(blendedBalance)}</strong> at the start of{" "}
              {engineResult.retirementYear} — your money lasts through
              retirement on the relocation budget.
            </>
          ) : (
            // No working years: already retired, so no balance at retirement.
            `On the relocation budget from ${moveYear}, your money lasts through retirement.`
          )}
        </span>
      </div>
    );
  }

  const { what, help } = MOVE_PROBLEM_TEXT[blended.problem];
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <span className="font-semibold text-amber-800">
        Move in {moveYear} falls short:
      </span>{" "}
      <span className="text-amber-700">
        On the relocation budget from {moveYear}, {what}
        {engineResult.earliestRelocateYear != null &&
        engineResult.earliestRelocateYear > moveYear
          ? ` The earliest viable move year is ${engineResult.earliestRelocateYear}.`
          : ` ${help}`}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Original recommendation banner (no moveYear)
// ---------------------------------------------------------------------------

function RecommendationBanner({
  engineResult,
}: {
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
          and the relocation budget, your money lasts through retirement, from{" "}
          {engineResult.retirementYear}.
        </span>
      </div>
    );
  }
  if (engineResult.earliestRelocateAge !== null) {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
        <span className="font-semibold text-blue-800">Recommendation:</span>{" "}
        <span className="text-blue-700">
          Save until <strong>{engineResult.earliestRelocateYear}</strong> — at
          that point your portfolio of{" "}
          <strong>
            {formatCurrency(engineResult.recommendedPortfolioToRelocate)}
          </strong>{" "}
          lasts through retirement, from {engineResult.retirementYear}, on the
          relocation budget.
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <span className="font-semibold text-amber-800">Warning:</span>{" "}
      <span className="text-amber-700">
        No move year works. On the relocation budget, your money runs out, a
        year&apos;s spending goes unmet, or a large purchase or your living
        costs take locked retirement money. Spend less, save more, or retire
        later.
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
      {formatCurrency(engineResult.recommendedPortfolioToRelocate)} lasts
      through retirement on the relocation budget.
    </div>
  );
}

/** Retirement money at retirement: staying beside the shown move, or a move now when none works. */
function BalanceCard({ engineResult }: Pick<Props, "engineResult">) {
  const planned = engineResult?.move?.source === "planned";
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="text-muted text-xs uppercase">
        {planned
          ? `Balance at Retirement (Move ${engineResult.move?.year})`
          : "Portfolio at Retirement"}
        <HelpTip
          text={
            planned
              ? RELOCATION_METRIC_TIPS.balanceAtRetirementMove
              : RELOCATION_METRIC_TIPS.portfolioAtRetirement
          }
        />
      </div>
      {engineResult === undefined ? (
        <Skeleton className="mt-1 h-7 w-24" />
      ) : engineResult === null ? (
        <div className="text-muted text-lg font-bold">—</div>
      ) : (
        <BalanceFigures engineResult={engineResult} />
      )}
    </div>
  );
}

function BalanceFigures(props: { engineResult: RelocationEngineResult }) {
  const { blended, currentBalanceAtRetirement: stay } = props.engineResult;
  const moved =
    blended?.balanceAtRetirement ??
    props.engineResult.relocationBalanceAtRetirement;
  return (
    <>
      <div
        className={`text-lg font-bold ${gainLossTextColor(moved - stay, "good")}`}
      >
        {moved >= stay ? "+" : ""}
        {formatCurrency(moved - stay)}
      </div>
      <div className="text-faint text-xs">
        {formatCurrency(stay)} → {formatCurrency(moved)}
      </div>
    </>
  );
}

const targetText = (t: number | null) =>
  t === null ? RELOCATION_COVERED_ARM.target : formatCurrency(t);
/** The FI targets' gap: both from the projection, or with none both from the calculator, never one
 *  of each. While the projection loads, which purchases count isn't known yet. */
function NestEggCard({
  result: r,
  engineResult,
}: Pick<Props, "result" | "engineResult">) {
  const [current, relocation] = engineResult
    ? [engineResult.currentFiTarget, engineResult.relocationFiTarget]
    : [r.current.fiTarget, r.relocation.fiTarget];
  const needed = fiTargetNeed(relocation) - fiTargetNeed(current);
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="text-muted text-xs uppercase">
        Additional Nest Egg Needed
        <HelpTip text={RELOCATION_METRIC_TIPS.additionalNestEgg} />
      </div>
      {engineResult === undefined ? (
        <Skeleton className="mt-1 h-7 w-24" />
      ) : (
        <>
          <div
            className={`text-lg font-bold ${overUnderTextColor(needed, "good")}`}
          >
            {needed > 0 ? "+" : ""}
            {formatCurrency(needed)}
          </div>
          <div className="text-faint text-xs">
            Target: {targetText(current)} → {targetText(relocation)}
          </div>
          {(current === null || relocation === null) && (
            <div className="text-faint mt-1 text-xs">
              {RELOCATION_COVERED_ARM.note}
            </div>
          )}
        </>
      )}
    </div>
  );
}
