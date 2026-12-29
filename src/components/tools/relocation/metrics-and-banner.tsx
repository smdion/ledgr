"use client";

/** A move's three effects: on the FI target and the FI year (the cards), and on whether the money
 *  lasts (the banner), with the notes under them. Stateless: it words the projection's answer.
 */

import { HelpTip } from "@/components/ui/help-tip";
import { Skeleton } from "@/components/ui/skeleton";
import {
  currencyOrDash,
  formatCurrency,
  maskAmountsInText,
} from "@/lib/utils/format";
import type { RelocationNote } from "@/lib/config/relocation-reasons";
import {
  MOVE_PROBLEM_TEXT,
  RELOCATION_DOLLARS,
  RELOCATION_METRIC_TIPS,
  RETIREMENT_SPENDS_ITS_BUDGET,
  relocationReasonText,
} from "@/lib/config/display-labels/relocation";
import { STATE_TAX_NOT_COVERED } from "@/lib/config/plan-exclusions";
import { overUnderTextColor } from "@/lib/utils/colors";
import { RELOCATION_COVERED_ARM } from "@/lib/config/display-labels";
import type { RelocationEngineResult } from "./types";

type Props = {
  /** What reading each scenario's pay left out (the analysis query's notes). */
  payNotes: readonly RelocationNote[];
  /** Engine-backed retirement projection result.
   *  undefined = still loading; null = error or no retirement settings. */
  engineResult: RelocationEngineResult | null | undefined;
  moveYear: number | null;
};

/** The notes worded, each sentence once: the projection's reasons, then the other notes. */
function bannerNotes({
  payNotes,
  engineResult,
}: Pick<Props, "payNotes" | "engineResult">): string[] {
  const notes: RelocationNote[] = [
    ...(engineResult?.reasons ?? []),
    ...payNotes,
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
  payNotes,
  engineResult,
  moveYear,
}: Props) {
  const blended = moveYear === null ? null : engineResult?.blended;
  const warnings = bannerNotes({ payNotes, engineResult });

  return (
    <>
      <p className="text-faint text-xs">{RELOCATION_DOLLARS}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EffectCard
          title="FI Target"
          tip={RELOCATION_METRIC_TIPS.fiTarget}
          engineResult={engineResult}
          Figures={FiTargetFigures}
        />
        <EffectCard
          title="FI Year"
          tip={RELOCATION_METRIC_TIPS.fiYear}
          engineResult={engineResult}
          Figures={FiYearFigures}
        />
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
// The FI target and FI year cards
// ---------------------------------------------------------------------------

type FiguresProps = { engineResult: RelocationEngineResult };

function EffectCard({
  title,
  tip,
  engineResult,
  Figures,
}: Pick<Props, "engineResult"> & {
  title: string;
  tip: string;
  Figures: React.ComponentType<FiguresProps>;
}) {
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="text-muted text-xs uppercase">
        {title}
        <HelpTip text={tip} />
      </div>
      {engineResult === undefined ? (
        <Skeleton className="mt-1 h-7 w-24" />
      ) : engineResult === null ? (
        <div className="text-muted text-lg font-bold">—</div>
      ) : (
        <Figures engineResult={engineResult} />
      )}
    </div>
  );
}

const targetText = (t: number | null) =>
  t === null ? RELOCATION_COVERED_ARM.target : formatCurrency(t);

/** What the move adds to the FI target, then the target staying and moving. */
function FiTargetFigures({ engineResult }: FiguresProps) {
  const {
    currentFiTarget: stay,
    relocationFiTarget: moved,
    fiTargetAdded: added,
  } = engineResult;
  return (
    <>
      <div className={`text-lg font-bold ${overUnderTextColor(added, "good")}`}>
        {added > 0 ? "+" : ""}
        {formatCurrency(added)}
      </div>
      <div className="text-faint text-xs">
        {targetText(stay)} → {targetText(moved)}
      </div>
      {(stay === null || moved === null) && (
        <div className="text-faint mt-1 text-xs">
          {RELOCATION_COVERED_ARM.note}
        </div>
      )}
    </>
  );
}

/** Whether the household is retired already: the comparison has no working years. Its plan spends
 *  the Retirement budget before and after a move. */
const alreadyRetired = ({ projectionRows }: RelocationEngineResult) =>
  projectionRows.length === 0;

/** The first working year at each FI target, staying and moving, beside the year the plan retires. */
function FiYearFigures({ engineResult }: FiguresProps) {
  const { currentFiYear, relocationFiYear, retirementYear } = engineResult;
  if (alreadyRetired(engineResult))
    return <div className="text-lg font-bold">Already retired</div>;
  const yearText = (year: number | null) =>
    year ?? `not before ${retirementYear}`;
  return (
    <>
      <div className="text-lg font-bold">
        {yearText(currentFiYear)} → {yearText(relocationFiYear)}
      </div>
      <div className="text-faint text-xs">
        You plan to retire in {retirementYear}.
      </div>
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
            // No working years: already retired, so no balance at retirement, and the plan spends
            // the Retirement budget before and after the move.
            "your money lasts through retirement on your Retirement budget."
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
        After a move in {moveYear}, {what}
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

function RecommendationBanner({ engineResult }: Pick<Props, "engineResult">) {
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
          Retirement settings are required to project your investments.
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
          With your current investments of{" "}
          <strong>
            {currencyOrDash(engineResult.recommendedPortfolioToRelocate)}
          </strong>
          {alreadyRetired(engineResult) ? "" : " and the relocation budget"},
          your money lasts through retirement, from{" "}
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
          that point your investments of{" "}
          <strong>
            {currencyOrDash(engineResult.recommendedPortfolioToRelocate)}
          </strong>{" "}
          last through retirement, from {engineResult.retirementYear}, on the
          relocation budget.
        </span>
      </div>
    );
  }
  const retired = alreadyRetired(engineResult);
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <span className="font-semibold text-amber-800">Warning:</span>{" "}
      <span className="text-amber-700">
        No move year works.{" "}
        {retired ? "Your" : "On the relocation budget, your"} money runs out, a
        year&apos;s spending goes unmet, or a large purchase or your living
        costs take locked retirement money.{" "}
        {retired ? "Spend less." : "Spend less, save more, or retire later."}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Earliest viable hint (secondary, shown below blended banner)
// ---------------------------------------------------------------------------

function EarliestViableHint({ engineResult }: FiguresProps) {
  if (engineResult.earliestRelocateYear === null) return null;
  return (
    <div className="text-faint text-xs">
      Earliest viable move year:{" "}
      <span className="text-secondary font-medium">
        {engineResult.earliestRelocateYear}
      </span>{" "}
      — investments of{" "}
      {currencyOrDash(engineResult.recommendedPortfolioToRelocate)} last through
      retirement.
    </div>
  );
}
