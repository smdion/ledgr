/** "Why this account, why this order" helpers shared by the advisor report and the table
 *  tooltips (re-exported from components/retirement-projection/projection-display.ts). Callers pass
 *  amounts already in the page's dollar mode. */
import type { EngineDecumulationYear } from "@/lib/pure/engine/types/index";
import type { BracketOptimizerResult } from "@/lib/pure/retirement/withdrawal-bracket-optimizer";
import type { WithdrawalSourceKind } from "@/lib/pure/engine";
import { formatCurrency } from "@/lib/utils/format";
import { REQUIRED_WITHDRAWALS_BEGIN } from "@/lib/config/display-labels/plain-names";
import { isRothType } from "@/lib/config/account-types";
import {
  DEFAULT_WITHDRAWAL_ROUTING_MODE,
  type WithdrawalRoutingMode,
} from "@/lib/config/withdrawal-routing";
import type { ReportWithdrawalStrategySection } from "./types";
import {
  describeBracketTargetChoice,
  describeDiscretionaryCapacityMath,
} from "./bracket-target-narrative";

/** What the routing modes that don't look at tax do with a year's withdrawal. */
const SET_ORDER_NARRATIVE: Record<
  Exclude<WithdrawalRoutingMode, "bracket_filling">,
  string
> = {
  waterfall:
    "Your withdrawal strategy takes each year's money from your accounts in the order you set, emptying one before it moves to the next.",
  percentage:
    "Your withdrawal strategy splits each year's money across your accounts by the percentages you set. When one runs short, the others cover the rest.",
};

const RMD_SENTENCE =
  "Once you reach the age the IRS requires distributions, those are factored in automatically.";

const TIER_SOURCE_LABEL: Record<WithdrawalSourceKind, string> = {
  roth: "Roth",
  brokerage: "Brokerage",
  hsa: "HSA",
};

/** A tier's `costRate` as tax per dollar withdrawn (gains pushed up, the 3.8% surtax and
 *  benefits made taxable included). A $0 Roth entry is `untaxed` (tax-free, IRC § 408A(d))
 *  or Roth growth taxed at a 0% rate; the draw says which. */
function describeTierRate(
  source: WithdrawalSourceKind,
  costRate: number,
  includesNiit: boolean,
  untaxed: boolean,
): string {
  if (roundedCents(costRate) === 0) {
    if (isRothType(source)) {
      return untaxed
        ? "cheapest available — tax-free: already-taxed Roth contributions, and growth too once the owner is 59½"
        : "cheapest available — Roth growth taxed at your current 0% rate";
    }
    // lint-violation-ok: `source` is a `WithdrawalSourceKind`, not
    // an AccountCategory; the strings overlap, so no account-types.ts
    // predicate applies.
    if (source === "brokerage") {
      return "cheapest available — inside your 0% capital-gains bracket, so these gains aren't taxed";
    }
    return "cheapest available";
  }
  const cost = `about ${centsPerDollar(costRate)} of tax per dollar drawn`;
  if (isRothType(source)) {
    return `${cost}: Roth growth is taxed as income, not your tax-free contributions`;
  }
  // lint-violation-ok: see the "roth"/"brokerage" note above — same
  // `WithdrawalSourceKind`, not an AccountCategory.
  if (source === "hsa") {
    return `${cost}: HSA money taken before 65 is taxed as income`;
  }
  // brokerage — the walk says whether it priced the surtax
  // (withdrawal-cost-ranking.ts), so nothing is inferred from the number.
  if (includesNiit) {
    return `${cost}, including the 3.8% Medicare surtax, since this draw crosses that income threshold`;
  }
  return `${cost}, on its long-term gains`;
}

/** A cost per dollar as cents: 0.188 → "18.8¢", 0.15 → "15¢". */
const roundedCents = (rate: number) => Number((rate * 100).toFixed(1));
const centsPerDollar = (rate: number) => `${roundedCents(rate)}¢`;

/**
 * "Why was this account used" for a year's discretionary withdrawals, read straight off
 * `discretionaryTierBreakdown` rather than re-derived from amounts.
 */
export function formatDiscretionaryTierBreakdown(
  breakdown:
    | {
        source: WithdrawalSourceKind;
        costRate: number;
        amount: number;
        includesNiit?: true;
        untaxed?: true;
      }[]
    | undefined,
): string | undefined {
  if (!breakdown || breakdown.length === 0) return undefined;
  // A tier with no real price (no filing status to rank by) isn't
  // explained as a rate.
  const parts = breakdown
    .filter((t) => Number.isFinite(t.costRate))
    .map((t) => {
      const rate = describeTierRate(
        t.source,
        t.costRate,
        !!t.includesNiit,
        !!t.untaxed,
      );
      return `${formatCurrency(t.amount)} ${TIER_SOURCE_LABEL[t.source]} (${rate})`;
    });
  if (parts.length === 0) return undefined;
  return `Household-wide, beyond the bracket target, cheapest source first: ${parts.join(" → ")}`;
}

/**
 * "Why is my RMD this amount": Uniform Lifetime divisor × prior year-end balance, per person
 * from `rmdByPerson` when present, else the household `rmdDivisor`/`priorYearEndTradBalance`.
 */
export function formatRmdDivisorDetail(
  yearRow: {
    rmdByPerson?: {
      personName: string;
      divisor?: number;
      priorYearEndTradBalance?: number;
    }[];
    rmdDivisor?: number;
    priorYearEndTradBalance?: number;
  },
  deflate: (v: number, year: number) => number,
  year: number,
): string | undefined {
  const perPerson = yearRow.rmdByPerson?.filter(
    (p) => p.divisor != null && p.priorYearEndTradBalance != null,
  );
  if (perPerson && perPerson.length > 0) {
    return perPerson
      .map(
        (p) =>
          `${p.personName}: balance ${formatCurrency(deflate(p.priorYearEndTradBalance!, year))} ÷ ${p.divisor!.toFixed(1)}`,
      )
      .join(" · ");
  }
  if (yearRow.rmdDivisor != null && yearRow.priorYearEndTradBalance != null) {
    return `Balance ${formatCurrency(deflate(yearRow.priorYearEndTradBalance, year))} ÷ ${yearRow.rmdDivisor.toFixed(1)} (IRS Uniform Lifetime Table)`;
  }
  return undefined;
}

/**
 * Advisor report withdrawal strategy: a short paragraph plus sample years (first RMD, first
 * detailed discretionary year, up to 3 more), built from the tooltip formatters above.
 */
export function buildWithdrawalStrategyNarrative(
  decumulationYears: EngineDecumulationYear[],
  deflate: (v: number, year: number) => number,
  bracketOptimizerResult?: BracketOptimizerResult | null,
): ReportWithdrawalStrategySection {
  const highlights: { year: number; detail: string }[] = [];

  const firstRmdYear = decumulationYears.find(
    (y) =>
      (y.rmdDivisor != null || (y.rmdByPerson?.length ?? 0) > 0) &&
      formatRmdDivisorDetail(y, deflate, y.year) != null,
  );
  if (firstRmdYear) {
    highlights.push({
      year: firstRmdYear.year,
      detail: `${REQUIRED_WITHDRAWALS_BEGIN}: ${formatRmdDivisorDetail(firstRmdYear, deflate, firstRmdYear.year)}`,
    });
  }

  const firstDiscretionaryYear = decumulationYears.find(
    (y) =>
      formatDiscretionaryTierBreakdown(y.discretionaryTierBreakdown) != null,
  );
  if (firstDiscretionaryYear) {
    const fdy = firstDiscretionaryYear;
    // Deflated: describeDiscretionaryCapacityMath's figures share this sentence,
    // so both must be in the same dollar mode.
    const deflatedBreakdown = fdy.discretionaryTierBreakdown?.map((t) => ({
      ...t,
      amount: deflate(t.amount, fdy.year),
    }));
    const breakdownDetail =
      formatDiscretionaryTierBreakdown(deflatedBreakdown)!;
    // "Why isn't brokerage draining before Roth"
    // — shares describeDiscretionaryCapacityMath with the table tooltip so
    // the two can never disagree.
    const capacityDetail = describeDiscretionaryCapacityMath(
      fdy.rothBasisCapacity != null && fdy.brokerageZeroLtcgCapacity != null
        ? {
            rothBasisCapacity: deflate(fdy.rothBasisCapacity, fdy.year),
            brokerageZeroLtcgCapacity: deflate(
              fdy.brokerageZeroLtcgCapacity,
              fdy.year,
            ),
          }
        : undefined,
      deflatedBreakdown,
      fdy.rmdOverrodeRouting,
    );
    highlights.push({
      year: firstDiscretionaryYear.year,
      detail: capacityDetail
        ? `${breakdownDetail} ${capacityDetail}`
        : breakdownDetail,
    });
  }

  const hasRmdYears = decumulationYears.some(
    (y) => y.rmdDivisor != null || (y.rmdByPerson?.length ?? 0) > 0,
  );
  const hasDiscretionaryYears = decumulationYears.some(
    (y) => (y.discretionaryTierBreakdown?.length ?? 0) > 0,
  );

  // Names the target rate (`rothBracketTarget`) and why, via the shared
  // describeBracketTargetChoice the table tooltip also calls; numeric when the
  // optimizer result exists, qualitative otherwise.
  // Only Bracket Filling draws to that target; the other modes keep the setting and don't use it.
  const routingMode =
    decumulationYears[0]?.config.withdrawalRoutingMode ??
    DEFAULT_WITHDRAWAL_ROUTING_MODE;
  const bracketTargetYear =
    routingMode === "bracket_filling"
      ? decumulationYears.find((y) => y.config.rothBracketTarget != null)
      : undefined;
  const bracketTarget = bracketTargetYear?.config.rothBracketTarget;
  const bracketTargetSentence =
    bracketTarget != null
      ? describeBracketTargetChoice(
          bracketOptimizerResult,
          bracketTarget,
          bracketTargetYear?.bracketRoom != null
            ? {
                // Deflated to today's dollars like every other figure here
                // (these are grown by bracket-growth.ts).
                incomeCeiling: deflate(
                  bracketTargetYear.bracketRoom.incomeCeiling,
                  bracketTargetYear.year,
                ),
                otherTaxableIncome: deflate(
                  bracketTargetYear.bracketRoom.otherTaxableIncome,
                  bracketTargetYear.year,
                ),
                traditionalCap: deflate(
                  bracketTargetYear.bracketRoom.traditionalCap,
                  bracketTargetYear.year,
                ),
                // The grown per-year deduction, matching the grown
                // bracketRoom (not the ungrown plan-level echo).
                standardDeduction:
                  bracketTargetYear.standardDeduction != null
                    ? deflate(
                        bracketTargetYear.standardDeduction,
                        bracketTargetYear.year,
                      )
                    : bracketTargetYear.standardDeduction,
              }
            : undefined,
        )
      : undefined;

  let narrative: string;
  if (routingMode !== "bracket_filling") {
    narrative = hasRmdYears
      ? `${SET_ORDER_NARRATIVE[routingMode]} ${RMD_SENTENCE}`
      : SET_ORDER_NARRATIVE[routingMode];
  } else if (hasRmdYears && hasDiscretionaryYears) {
    narrative =
      "Your withdrawal strategy fills your target tax bracket from Traditional accounts first, then draws " +
      "any remaining need from whichever account costs the least in taxes — Roth basis and brokerage gains " +
      `in your 0% capital-gains room first, then the next-cheapest source. ${RMD_SENTENCE}`;
  } else if (hasDiscretionaryYears) {
    narrative =
      "Your withdrawal strategy fills your target tax bracket from Traditional accounts first, then draws " +
      "any remaining need from whichever account costs the least in taxes — Roth basis and brokerage gains " +
      "in your 0% capital-gains room first, then the next-cheapest source.";
  } else {
    narrative =
      "Your withdrawal strategy fills your target tax bracket from Traditional accounts first to meet your " +
      "spending need for the year.";
  }

  return {
    narrative: bracketTargetSentence
      ? `${bracketTargetSentence} ${narrative}`
      : narrative,
    highlights,
  };
}
