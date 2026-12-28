/** A table row's notices: the year's unmet need, penalty and pay left out, worded from
 *  the year's own facts, then the engine's warnings. */
import type { Worded } from "@/lib/config/display-labels/projection-notes";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { gapUnmetNeedMaterial, moneyGone } from "@/lib/pure/engine";
import { PAY_LEFT_OUT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import { UNMET_PART_LABEL, unmetBasisNote } from "@/lib/config/display-labels";
import { EARLY_ACCESS_NOT_COVERED } from "@/lib/config/eligibility-labels";
import { nonMedicalPenaltyRate } from "@/lib/config/account-types";
import { formatCurrency } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import type { ProjectionState } from "../projection-table-types";

/** A penalty under a dollar is rounding, not a warning. */
const LEAST_PENALTY_NAMED = 1;

/**
 * The household's unmet need, by the year's materiality test, under any row
 * filter, in the tooltip's dollars.
 */
export function unmetNeedNotice(
  year: EngineYearProjection,
  deflate: ProjectionState["deflate"],
): string | undefined {
  const money = (amount: number) => formatCurrency(deflate(amount, year.year));
  if (year.phase === "accumulation") {
    const gap = year.gapDraw;
    if (!gap || !gapUnmetNeedMaterial(gap)) return undefined;
    return `${money(gap.unmetNeed)} of this year's spending can't be funded with a paycheck gone.`;
  }
  if (!year.unmetNeedMaterial || year.unmetNeed === undefined) return undefined;
  const basis = unmetBasisNote(year.unmetNeedBasis);
  const lead = `${money(year.unmetNeed)}${basis} of this year's spending can't be funded`;
  const portfolio = year.nonRetirementShortfall ?? 0;
  if (portfolio > 0)
    return `${lead}. ${UNMET_PART_LABEL.nonRetirement} could cover ${money(portfolio)} of it.`;
  return moneyGone(year)
    ? `${lead}: retirement money has run out.`
    : `${lead}.`;
}

/**
 * The year's early-withdrawal penalty, in both phases: how much locked money was drawn, and its
 * cost. A 10% penalty can be one a rule Ledgr leaves out would avoid, so it names those rules.
 */
export function penaltyNotice(
  year: EngineYearProjection,
  deflate: ProjectionState["deflate"],
): string | undefined {
  const money = (amount: number) => formatCurrency(deflate(amount, year.year));
  const drawn = year.individualAccountBalances.flatMap((a) =>
    a.draw?.penalized ? [{ ...a.draw.penalized, category: a.category }] : [],
  );
  const cost = sumBy(drawn, (d) => d.cost);
  if (cost < LEAST_PENALTY_NAMED) return undefined;
  const lead = `${money(sumBy(drawn, (d) => d.amount))} of this year's withdrawals is locked money, taken because open money ran out: ${money(cost)} early-withdrawal penalty.`;
  return drawn.some((d) => nonMedicalPenaltyRate(d.category) === null)
    ? `${lead} Not covered: ${EARLY_ACCESS_NOT_COVERED}`
    : lead;
}

/** The row's notices: the year's unmet need first, then its penalty, its pay left out and the
 *  engine's warnings. */
export function yearNotices(
  year: Worded<EngineYearProjection>,
  deflate: ProjectionState["deflate"],
): string[] {
  const unmet = unmetNeedNotice(year, deflate);
  const penalty = penaltyNotice(year, deflate);
  const payLeftOut = year.phase === "decumulation" && year.payLeftOut;
  return [
    ...(unmet === undefined ? [] : [unmet]),
    ...(penalty === undefined ? [] : [penalty]),
    ...(payLeftOut ? [PAY_LEFT_OUT_NOTE] : []),
    ...year.warnings,
  ];
}
