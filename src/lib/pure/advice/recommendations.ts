/**
 * One ranked list of what to do next, mapped from results other engines already judged
 * (Milestones). Nothing here judges a rule or computes a dollar figure.
 */
import {
  MILESTONE_RECOMMENDATIONS,
  RECOMMENDATION_AREAS,
  type RecommendationArea,
} from "@/lib/config/recommendations";
import type { Focus } from "@/lib/config/focus-topics";
import type { MilestoneSource } from "@/lib/config/milestones";
import type { BudgetFit } from "@/lib/pure/advice/budget-fit";
import type {
  MilestoneImpact,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones.types";

export type RecommendationUrgency = "now" | "soon";

export type Recommendation = {
  /** Stable: the source's own id (e.g. the milestone id). */
  id: string;
  area: RecommendationArea;
  urgency: RecommendationUrgency;
  /** A name for the item (not shown on its row — the action stands alone). */
  title: string;
  /** What to do, in one short line that stands on its own: the verb, who
   *  or which account, how much. No "how" or caveats — those go in context. */
  action: string;
  /** The how, the fallback and the figures behind it — the small line. Uses
   *  what Ledgr knows (the household's filing status, names, accounts)
   *  instead of asking the reader. */
  context: string;
  impact: MilestoneImpact | null;
  /** Whether the action's amount a month fits the monthly budget: a note, never ranked on. */
  budgetFit?: BudgetFit;
  /** A yearly saving shown in retirement terms; never ranks the list. */
  yearlySaving?: number;
  /** What the recommendation is about — where its link lands. */
  focus: Focus;
  source: MilestoneSource | "ledgr";
  /** An error to fix: it can be snoozed but never dismissed for good. */
  snoozeOnly?: boolean;
  /** The FOO step the item acts on (config `fooStep`). */
  fooStep?: number;
  /** Set only by rankRecommendations: a FOO step after the first open one ("After that"). */
  later?: true;
};

/**
 * A yearly amount (impact or saving) compounded to the last of the plan's yearly rates, added
 * at each year's end. One-time impacts move money rather than gain it, so they have no value.
 */
export function retirementValue(
  r: Pick<Recommendation, "impact" | "yearlySaving">,
  yearlyRates: readonly number[],
): number | null {
  const amount =
    r.impact?.kind === "perYear" ? r.impact.amount : r.yearlySaving;
  if (amount === undefined || yearlyRates.length === 0) return null;
  return yearlyRates.reduce((v, rate) => v * (1 + rate) + amount, 0);
}

/** An open FOO step: behind, so not reached and not waiting on information (a step to set up
 *  waits). currentFooStep and the recommendations both read it. */
export const isOpenFooStep = (r: Pick<MilestoneResult, "status">) =>
  r.status === "behind";

/** Behind (or alerting) milestones with a next step, in their configured area, and a
 *  `setUp` one still unknown. Urgency is the milestone's own: alert → now, else soon. */
export function recommendationsFromMilestones(
  results: readonly MilestoneResult[],
  /** Subjects (e.g. funds) another recommendation already covers more
   *  precisely — a milestone about nothing else steps aside. */
  covered: ReadonlySet<string> = new Set(),
): Recommendation[] {
  const byId = new Map(results.map((r) => [r.id, r]));
  const out: Recommendation[] = [];
  for (const { id, area, setUp, fooStep } of MILESTONE_RECOMMENDATIONS) {
    const r = byId.get(id);
    if (!r || !r.nextStep) continue;
    const toSetUp = setUp && r.status === "unknown";
    if (!r.alert && r.status !== "behind" && !toSetUp) continue;
    if (r.subjects?.length && r.subjects.every((x) => covered.has(x))) continue;
    out.push({
      id,
      area,
      urgency: r.alert ? "now" : "soon",
      title: r.title,
      action: r.nextStep,
      context: r.headline,
      impact: r.impact,
      budgetFit: r.budgetFit,
      yearlySaving: r.yearlySaving,
      focus: r.focus,
      source: r.source,
      fooStep: isOpenFooStep(r) ? fooStep : undefined,
    });
  }
  return out;
}

/** The FOO steps open now: each configured step whose milestone is open. */
export function openFooSteps(
  results: readonly MilestoneResult[],
): ReadonlySet<number> {
  const open = new Set(results.filter(isOpenFooStep).map((r) => r.id));
  return new Set(
    MILESTONE_RECOMMENDATIONS.flatMap((m) =>
      m.fooStep !== undefined && open.has(m.id) ? [m.fooStep] : [],
    ),
  );
}

const URGENCY_ORDER: Record<RecommendationUrgency, number> = {
  now: 0,
  soon: 1,
};

/** An item that folds into a later FOO step's item while that step waits. */
const FOLDS_INTO = new Map<string, string>(
  MILESTONE_RECOMMENDATIONS.flatMap((m) =>
    m.foldsInto ? [[m.id, m.foldsInto]] : [],
  ),
);

/** Ranks and drops: an item folding into a `later` step's item is left out. "Now" items with no
 *  step lead, then the first open FOO step; later steps are `later`, last, in step order. Then
 *  urgency, the larger yearly amount (one-time and yearly never compared), the configured order. */
export function rankRecommendations(
  recommendations: readonly Recommendation[],
): Recommendation[] {
  const areaOrder = new Map(RECOMMENDATION_AREAS.map((a, i) => [a.key, i]));
  const configOrder = new Map(
    MILESTONE_RECOMMENDATIONS.map((m, i) => [m.id as string, i]),
  );
  const perYear = (r: Recommendation) =>
    r.impact?.kind === "perYear" ? r.impact.amount : 0;
  // The lead step comes from the milestone items only, so any subset holding them agrees on it.
  const first = Math.min(
    ...recommendations.map((r) =>
      configOrder.has(r.id) ? (r.fooStep ?? Infinity) : Infinity,
    ),
  );
  // A "now" item with no step leads (-2), then the lead step and any earlier one (-1).
  const place = (r: Recommendation) => {
    if (r.fooStep === undefined) return r.urgency === "now" ? -2 : 0;
    return r.fooStep <= first ? -1 : r.fooStep;
  };
  const later = new Set(
    recommendations.filter((r) => place(r) > 0).map((r) => r.id),
  );
  return recommendations
    .filter((r) => !later.has(FOLDS_INTO.get(r.id) ?? ""))
    .map((r) => (later.has(r.id) ? { ...r, later: true as const } : r))
    .sort(
      (a, b) =>
        place(a) - place(b) ||
        URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency] ||
        perYear(b) - perYear(a) ||
        (areaOrder.get(a.area) ?? 99) - (areaOrder.get(b.area) ?? 99) ||
        (configOrder.get(a.id) ?? 99) - (configOrder.get(b.id) ?? 99),
    );
}
