/**
 * "What your plan assumes" recommendations, from the plan settings reading's Simulation answer:
 * a spending raise below inflation, and the cuts a strategy makes in bad runs. Each shows only
 * when it applies. Only words the reading's figures: no new rule.
 */
import type { PlanSettingsReading } from "@/lib/pure/retirement/plan-settings-reading";
import type { Recommendation } from "@/lib/pure/advice/recommendations";
import { spendingRaiseText } from "@/lib/config/display-labels/spending-raise";
import { WORST_RUNS } from "@/lib/config/display-labels/simulation-runs";
import { NO_RAISE_WORDS } from "@/lib/config/display-labels/strategy-spending";
import { formatPercent } from "@/lib/utils/format";

type Simulation = NonNullable<PlanSettingsReading["simulation"]>;

const whole = (share: number) => Math.round(share * 100);

/** The budget item, when the budget buys less at the end (a raise below inflation). */
function buyingPowerItem(s: Simulation): Recommendation[] {
  const power = s.budgetBuyingPower;
  if (!power || whole(power.share) >= 100) return [];
  const apart = power.spendingApart;
  const effect = apart
    ? `${apart.strategy}'s spending ${NO_RAISE_WORDS[apart.use]}. The raise changes the budget that spending is measured against, not the spending. A budget that buys less makes "vs budget" easier to meet.`
    : "That can be the plan: many households spend less as they age.";
  return [
    {
      id: "plan:budgetBuyingPower",
      area: "plan",
      urgency: "soon",
      title: "Retirement budget's buying power",
      action: `Check your spending raise: by ${power.to.year} your Retirement budget buys ${formatPercent(power.share, 0)} of what it buys in ${power.from.year}`,
      context: `After you retire, your budget grows by its Spending raise, ${spendingRaiseText(power.raise)}, while the Simulation's prices rise ${formatPercent(s.inflation, 1)}. ${effect} The Spending raise is set on the Retirement page.`,
      impact: null,
      focus: { topic: "retirementProjection" },
      source: "ledgr",
    },
  ];
}

/** The cuts item, when the runs that cut deepest spend at least 1% below the budget. A whole
 *  cut means those runs ran out, which the success rate already shows. */
function cutsItem(s: Simulation): Recommendation[] {
  const cuts = s.cuts && s.cuts !== "notRun" ? s.cuts : null;
  if (!cuts || cuts.deepest === null) return [];
  const cut = whole(cuts.deepest);
  if (cut < 1 || cut >= 100) return [];
  return [
    {
      id: "plan:spendingCuts",
      area: "plan",
      urgency: "soon",
      title: "Spending cuts in bad runs",
      action: `Know your spending cuts: in ${WORST_RUNS}, ${cuts.strategy} takes spending ${formatPercent(cuts.deepest, 0)} below your Retirement budget at its lowest`,
      context:
        "The Simulation counts a run that cuts spending and keeps money as a success, so its success rate doesn't show these cuts. The strategy is set on the Retirement page.",
      impact: null,
      focus: { topic: "retirementProjection" },
      source: "ledgr",
    },
  ];
}

/** Both items from the Simulation's answer; none while it loads or isn't set up. */
export function recommendationsFromPlanSettings(
  simulation: Simulation | null | undefined,
): Recommendation[] {
  if (!simulation) return [];
  return [...buyingPowerItem(simulation), ...cutsItem(simulation)];
}
