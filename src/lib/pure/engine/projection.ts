/**
 * Contribution/distribution engine: projects accumulation and decumulation in one pass with
 * per-year sticky-forward overrides. Year logic lives in projection-year-handlers/.
 */
import type {
  EngineYearProjection,
  ProjectionInput,
  ProjectionResult,
} from "./types/projection-result";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { firstSpendingYear } from "@/lib/pure/retirement/spending-years";
import { roundToCents } from "../../utils/math";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import { validateEngineInputs } from "./input-validation";
import { coverNegativeParts, type UncoveredPart } from "./opening-cover";
import { resolveDecumulationConfig } from "./override-resolution";
import { buildProjectionContext } from "./projection-year-handlers/context";
import { resolveLumpSums } from "./lump-sum-targets";
import { unchargedOneTimeExpenses } from "./one-time-expenses";
import { buildProjectionState } from "./projection-year-handlers/state";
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

/** The note for an account's money below $0 that its own kind of account
 *  couldn't cover. */
function uncoveredPartNote({ name, amount }: UncoveredPart): string {
  return `${name} is saved below $0, and the other accounts of its type in the same Retirement or Portfolio group can't cover $${amount.toFixed(2)} of it, so the projection counts that $${amount.toFixed(2)} as $0.`;
}

/** The planned brokerage withdrawals dated outside the projected working
 *  years: only a working year draws one. */
function undrawnWithdrawals(
  withdrawals: ProjectionInput["brokerageWithdrawals"],
  years: readonly EngineYearProjection[],
) {
  const working = new Set(
    years.filter((y) => y.phase === "accumulation").map((y) => y.year),
  );
  return (withdrawals ?? []).filter((w) => !working.has(w.year));
}

export function calculateProjection(
  givenInput: ProjectionInput,
): ProjectionResult {
  noteEngineRun();
  const warnings: string[] = [];
  const validated = validateEngineInputs(givenInput, warnings);
  // Every reader of the opening money reads it covered (no part below $0).
  const opening = coverNegativeParts(givenInput.individualAccounts);
  const input = { ...givenInput, individualAccounts: opening.parts };
  warnings.push(...opening.uncovered.map(uncoveredPartNote));

  // Warn if percentage mode is selected but no withdrawal splits are configured
  if (
    input.decumulationDefaults.withdrawalRoutingMode === "percentage" &&
    !input.decumulationDefaults.withdrawalSplits
  ) {
    warnings.push(
      `Percentage withdrawal mode selected but no withdrawal splits configured — each year is drawn from every account in proportion to what each can give. An admin can set the splits on ${RETIREMENT_PROFILE_PLACE}, under Taxes in Retirement.`,
    );
  }

  // A stored row without the overlay switch (no converter reached it) reads as on.
  if (
    input.decumulationDefaults.distributionTaxRates.rothBracketOverlay === null
  )
    warnings.push(
      "Your saved retirement settings have no Roth bracket overlay setting, so it was read as on, as earlier versions ran it.",
    );

  // Build immutable context (with each lump sum's target) and mutable state
  const lumpSums = resolveLumpSums(input);
  const ctx = {
    ...buildProjectionContext(input, validated),
    lumpSumTargets: lumpSums.targets,
    lumpSumsByYear: lumpSums.byYear,
  };

  // Date/age boundary validation: retired from year 0, with none of it worked.
  if (
    !isWorkingYear(input, input.asOfDate.getFullYear()) &&
    yearShares(false, 0, ctx).workShare === 0
  ) {
    warnings.push(
      `Retirement year (${input.retirementYear}) is this year or earlier — entire projection will be in decumulation.`,
    );
  }
  if (input.retirementYear > input.projectionEndYear) {
    warnings.push(
      `Retirement year (${input.retirementYear}) is beyond the projection's end (${input.projectionEndYear}) — retirement phase will never be reached.`,
    );
  }

  const state = buildProjectionState(input, ctx);

  // Main projection loop
  for (let y = 0; y < ctx.yearsToProject; y++) {
    const setup = runPreYearSetup(ctx, state, y);
    recordPaidYear(ctx, state, setup);

    if (setup.isAccumulation) {
      runAccumulationYear(ctx, state, y, setup);
    } else {
      runDecumulationYear(ctx, state, y, setup);
    }
  }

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
