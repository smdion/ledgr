/**
 * Contribution/distribution engine: projects accumulation and decumulation in one pass with
 * per-year sticky-forward overrides. Year logic lives in projection-year-handlers/.
 */
import type {
  EngineYearProjection,
  ProjectionInput,
  ProjectionResult,
} from "./types/projection-result";
import type { ProjectionNote } from "@/lib/config/projection-notes";
import { firstSpendingYear } from "@/lib/pure/retirement/spending-years";
import { roundToCents } from "../../utils/math";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import { validateEngineInputs } from "./input-validation";
import { coverNegativeParts } from "./opening-cover";
import { resolveDecumulationConfig } from "./override-resolution";
import { buildProjectionContext } from "./projection-year-handlers/context";
import { resolveLumpSums } from "./lump-sum-targets";
import { unchargedOneTimeExpenses } from "./one-time-expenses";
import { runOpeningYears } from "./projection-year-handlers/opening-years";
import type { ProjectionLoopState } from "./projection-year-handlers/types";
import { runPreYearSetup } from "./projection-year-handlers/pre-year-setup";
import { recordPaidYear } from "./projection-year-handlers/last-paid-year";
import { isWorkingYear } from "./projection-year-handlers/year-phase";
import { yearShares } from "./projection-year-handlers/stated-need";
import { runAccumulationYear } from "./projection-year-handlers/accumulation-year";
import { runDecumulationYear } from "./projection-year-handlers/decumulation-year";
import { noteEngineRun } from "../../utils/engine-runs";

// ---------------------------------------------------------------------------
// Main engine
// ---------------------------------------------------------------------------

/** The planned brokerage withdrawals dated outside the projected years. */
function undrawnWithdrawals(
  withdrawals: ProjectionInput["brokerageWithdrawals"],
  years: readonly EngineYearProjection[],
) {
  const projected = new Set(years.map((y) => y.year));
  return (withdrawals ?? []).filter((w) => !projected.has(w.year));
}

export function calculateProjection(
  givenInput: ProjectionInput,
): ProjectionResult {
  noteEngineRun();
  const warnings: ProjectionNote[] = [];
  const validated = validateEngineInputs(givenInput, warnings);
  // Every reader of the opening money reads it covered (no part below $0).
  const opening = coverNegativeParts(givenInput.individualAccounts);
  const input = { ...givenInput, individualAccounts: opening.parts };
  for (const { name, amount } of opening.uncovered)
    warnings.push({ kind: "part-below-zero", name, amount });

  // Warn if percentage mode is selected but no withdrawal splits are configured
  if (
    input.decumulationDefaults.withdrawalRoutingMode === "percentage" &&
    !input.decumulationDefaults.withdrawalSplits
  ) {
    warnings.push({ kind: "withdrawal-splits-missing" });
  }

  // A stored row without the overlay switch (no converter reached it) reads as on.
  if (
    input.decumulationDefaults.distributionTaxRates.rothBracketOverlay === null
  )
    warnings.push({ kind: "bracket-overlay-unset" });

  // Build immutable context (with each lump sum's target) and mutable state
  const lumpSums = resolveLumpSums(input);
  const ctx = {
    ...buildProjectionContext(input, validated),
    lumpSumTargets: lumpSums.targets,
    lumpSumsByYear: lumpSums.byYear,
  };

  const { retirementYear, projectionEndYear } = input;
  // Date/age boundary validation: retired from year 0, with none of it worked.
  if (
    !isWorkingYear(input, input.asOfDate.getFullYear()) &&
    yearShares(false, 0, ctx).workShare === 0
  ) {
    warnings.push({ kind: "retired-from-the-start", retirementYear });
  }
  if (retirementYear > projectionEndYear) {
    warnings.push({
      kind: "retirement-past-the-end",
      retirementYear,
      projectionEndYear,
    });
  }

  const runYear = (state: ProjectionLoopState, y: number) => {
    const setup = runPreYearSetup(ctx, state, y);
    recordPaidYear(ctx, state, setup);

    if (setup.isAccumulation) {
      runAccumulationYear(ctx, state, y, setup);
    } else {
      runDecumulationYear(ctx, state, y, setup);
    }
  };

  // Main projection loop
  const { state, next } = runOpeningYears(input, ctx, runYear);
  for (let y = next; y < ctx.yearsToProject; y++) runYear(state, y);

  const undrawn = undrawnWithdrawals(
    input.brokerageWithdrawals,
    state.projectionByYear,
  );
  const uncharged = unchargedOneTimeExpenses(input, state.projectionByYear);

  // Sustainable withdrawal at retirement, a rate a year: the first year that spends, its
  // `targetWithdrawal` (tax-grossed need before RMDs force more) over its share of the year.
  const spends = firstSpendingYear(state.projectionByYear);
  const sustainableWithdrawal = spends
    ? roundToCents(yearlyRate(spends.targetWithdrawal, spends.proRateFraction))
    : // Decumulation never reached in the window: no strategy ran, so use
      // the `balance × withdrawalRate` reference figure ($0 if missing).
      roundToCents(
        (state.projectionByYear.find((p) => p.year === input.retirementYear)
          ?.retirementBalance ?? 0) *
          resolveDecumulationConfig(
            input.retirementYear,
            input.decumulationDefaults,
            ctx.sortedDecumulationOverrides,
          ).withdrawalRate,
      );

  return {
    projectionByYear: state.projectionByYear,
    openingRetirementBalance: state.openingRetirementBalance,
    firstOverflowYear: state.firstOverflowYear,
    firstOverflowAge: state.firstOverflowAge,
    firstOverflowAmount: state.firstOverflowAmount,
    retirementDepletionYear: state.retirementDepletionYear,
    retirementDepletionAge: state.retirementDepletionAge,
    sustainableWithdrawal,
    firstDecumulationYearStatedNeed: state.firstDecumulationYearStatedNeed,
    strategyAnchorRate: state.spendingState.capturedAnchorRate,
    accountDepletions: state.accountDepletions,
    ...(undrawn.length > 0 ? { undrawnBrokerageWithdrawals: undrawn } : {}),
    ...(uncharged.length > 0 ? { unchargedOneTimeExpenses: uncharged } : {}),
    warnings,
    holdsRealAccount: ctx.holdsRealAccount,
    unresolvedLumpSums: lumpSums.unresolved,
  };
}
