/**
 * The Dashboard's Basic view in words: each question's answer from figures its page already works
 * out. Nothing is calculated here; `use-basic-answers` reads the figures.
 */
import type { RouterOutputs } from "@/lib/trpc";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatSavingsRate,
  formatSuccessPercent,
} from "@/lib/utils/format";
import { formatList } from "@/lib/utils/format-list";
import {
  BASIC_NEEDS,
  type PageLink,
} from "@/lib/config/display-labels/basic-dashboard";
import { focusHref } from "@/lib/config/focus-topics";
import { FIXED_ON } from "@/components/ui/not-configured-notice";
import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  type ProjectionNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import {
  isRetired,
  NO_PAY,
} from "@/lib/pure/advice/milestones/wealth-level-words";
import type {
  MilestoneInput,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import type { wholeDollarMonth } from "@/lib/pure/savings/savings-capacity";
import { employerMatchIn } from "@/lib/pure/contributions/savings-rate";
import { checkupStatus, type CheckupLight } from "../checkup-status";
import type { planDuration } from "../retirement-card-stats";
import type { CardGoalLine } from "../savings-goals-card-status";

export type Answer =
  | {
      kind: "answer";
      light: CheckupLight;
      answer: string;
      /** What is behind the answer, joined with dots. */
      notes: string[];
      /** A place on the page closer to the answer than its top. */
      href?: string;
    }
  /** Nothing to answer with yet: what it needs, and where an admin adds it. */
  | { kind: "needs"; needs: string; fix?: PageLink };

const dollars = (amount: number) => formatCurrency(amount, 0);
const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const needs = (what: keyof typeof BASIC_NEEDS): Answer => ({
  kind: "needs",
  ...BASIC_NEEDS[what],
});

/** Why no pay counts: retired, no active Salary Profile, or no job with pay yet. */
export type NoPay = "retired" | "salaryProfile" | "job";

export function whyNoPay(
  lacksSalaryProfile: boolean,
  input: MilestoneInput | null,
): NoPay {
  if (lacksSalaryProfile) return "salaryProfile";
  // A new household has no year on record, so nothing says it is retired.
  return input && input.years.length > 0 && isRetired(input)
    ? "retired"
    : "job";
}

const noPayAnswer = (why: NoPay, notes: string[] = []): Answer =>
  why === "retired"
    ? { kind: "answer", light: "gray", answer: NO_PAY, notes }
    : needs(why);

type Month = ReturnType<typeof wholeDollarMonth>;

export function takeHomeAnswer(
  pay: { names: string[]; month: Month } | NoPay,
): Answer {
  if (typeof pay === "string") return noPayAnswer(pay);
  const { names, month } = pay;
  return {
    kind: "answer",
    light: "gray",
    answer: `${dollars(month.takeHome)} a month`,
    notes: [
      "After tax + deductions",
      ...(names.length > 1
        ? names.map((name, i) => `${name} ${dollars(month.takeHomes[i]!)}`)
        : []),
    ],
  };
}

export function budgetAnswer({
  pay,
  budgetMonthlyTotal,
  toGoals,
  spentShare,
}: {
  pay: { month: Month } | NoPay;
  /** Null with no budget, or nothing budgeted yet. */
  budgetMonthlyTotal: number | null;
  /** The savings goals' monthly amounts. */
  toGoals: number;
  /** Null with no budget app. */
  spentShare: number | null;
}): Answer {
  if (budgetMonthlyTotal === null)
    return needs(
      typeof pay === "string" && pay !== "retired" ? "payAndBudget" : "budget",
    );
  const spent =
    spentShare === null
      ? []
      : [`${formatPercent(spentShare)} spent this month`];
  if (typeof pay === "string")
    return noPayAnswer(pay, [
      `Budget ${dollars(budgetMonthlyTotal)} a month`,
      ...spent,
    ]);
  const left = pay.month.left!;
  const goals = dollars(toGoals);
  return {
    kind: "answer",
    light: left < 0 ? "red" : "green",
    answer:
      left < 0
        ? `${dollars(-left)} a month short`
        : `${dollars(left)} a month left`,
    notes: [
      `Budget ${dollars(pay.month.budget!)} a month`,
      ...(toGoals <= 0
        ? []
        : toGoals <= left
          ? [`${goals} of what's left goes to savings goals`]
          : [`${goals} a month goes to savings goals`]),
      ...spent,
    ],
  };
}

/** A household with no year on record yet has no milestones: `r` is undefined. */
export function surpriseAnswer(
  r: MilestoneResult | undefined,
  efund: { balanceWithRepay: number; essentialMonthlyExpenses: number } | null,
): Answer {
  if (r?.value?.kind !== "months" || !efund)
    return needs(
      efund?.essentialMonthlyExpenses === 0 ? "essentials" : "emergencyFund",
    );
  return {
    kind: "answer",
    light: checkupStatus(r),
    answer: `${formatNumber(r.value.amount, 1)} months covered`,
    notes: [
      `Emergency fund ${dollars(efund.balanceWithRepay)}`,
      ...(r.note ? [r.note] : []),
      ...(r.status === "behind" && r.target?.kind === "months"
        ? [`the goal is ${r.target.amount} months`]
        : []),
    ],
  };
}

export function savingAnswer(
  reading: RouterOutputs["projection"]["readings"]["getSavingsRate"],
  noPay: NoPay,
): Answer {
  if (reading.leads === "none") return noPayAnswer(noPay);
  const { verdict, switches, withMatch, withoutMatch } = reading;
  const match = employerMatchIn(withMatch.counted, withoutMatch.counted);
  const { rate } = (switches.excludeMatch ? withoutMatch : withMatch).counted;
  return {
    kind: "answer",
    light: verdict.level,
    answer: `${formatSavingsRate(rate)} of pay`,
    notes: [
      `The goal is ${formatSavingsRate(verdict.bars[0])}`,
      ...(switches.includePortfolio ? [] : ["retirement only"]),
      ...(match > 0
        ? [
            `employer match ${switches.excludeMatch ? "not counted" : "counted"}`,
            `${dollars(match)} a year of match`,
          ]
        : []),
    ],
  };
}

export type GoalRow = { goalId: number; name: string; line: CardGoalLine };
type ShortLine = Extract<
  CardGoalLine,
  { kind: "overdrawn" | "needed" | "short" }
>;

/** The worst first, as the Savings Goals card colours them: red, then amber. */
const SHORT_KINDS = ["overdrawn", "needed", "short"] as const;
const isShort = (goal: GoalRow): goal is GoalRow & { line: ShortLine } =>
  SHORT_KINDS.some((kind) => kind === goal.line.kind);

/** A shortfall in whole dollars, in cents when it's under a dollar. */
const shortBy = (amount: number) => formatCurrency(amount, amount < 1 ? 2 : 0);

function shortWords(name: string, line: ShortLine): [string, string | null] {
  switch (line.kind) {
    case "overdrawn": {
      const { month, amount, descriptions } = line.shortfalls[0]!;
      return [
        `${name} is ${shortBy(amount)} short`,
        `in ${month}${descriptions.length > 0 ? ` (${descriptions.join(", ")})` : ""}`,
      ];
    }
    case "needed":
      return [
        `${name} needs ${shortBy(line.needed)}`,
        line.noContribution ? "no contribution" : null,
      ];
    case "short":
      return [
        `${name} is ${shortBy(line.amount)} short`,
        `by ${formatDate(line.targetDate, "short")}`,
      ];
  }
}

/** `goals` are the household's savings goals, the emergency fund among them only when it's
 *  overdrawn: its months have their own question. */
export function goalsAnswer(goals: readonly GoalRow[]): Answer {
  if (goals.length === 0) return needs("goal");
  const short = goals
    .filter(isShort)
    .sort(
      (a, b) =>
        SHORT_KINDS.indexOf(a.line.kind) - SHORT_KINDS.indexOf(b.line.kind),
    );
  const [worst] = short;
  if (!worst)
    return {
      kind: "answer",
      light: "green",
      answer: "No goal is short",
      notes: [formatList(goals.map((g) => g.name))],
    };
  const [answer, when] = shortWords(worst.name, worst.line);
  const others = short.length - 1;
  const rest =
    others > 0
      ? `${others} other goal${others === 1 ? " is" : "s are"} short too`
      : goals.length > 1
        ? "no other goal is short"
        : null;
  return {
    kind: "answer",
    light: worst.line.kind === "short" ? "yellow" : "red",
    answer,
    notes: [when, rest]
      .filter((note) => note !== null)
      .map((note, i) => (i === 0 ? capitalized(note) : note)),
    href: focusHref({ topic: "savingsGoal", goalId: worst.goalId }),
  };
}

/** What a projection that isn't set up needs. */
export function projectionNeeds(why: ProjectionNotConfigured | null): Answer {
  if (why === null)
    return {
      kind: "needs",
      needs:
        "Add a person and configure retirement settings to see projections.",
    };
  const fixed = FIXED_ON[why];
  return {
    kind: "needs",
    needs:
      why === "no_retirement_budget"
        ? "Needs a Retirement budget"
        : PROJECTION_NOT_CONFIGURED_MESSAGE[why],
    ...(fixed ? { fix: { href: fixed.href, label: fixed.words } } : {}),
  };
}

export function moneyLastsAnswer(
  duration: NonNullable<ReturnType<typeof planDuration>>,
  reading: RouterOutputs["projection"]["readings"]["getPlanVerdict"],
  plan: { retired: boolean; retirementYear: number; yearsToRetirement: number },
): Answer {
  const { failure, text } = duration;
  // The Projection holds and the Simulation is under its bar: the plan verdict's own words.
  const simulationShort = !failure && reading.verdict.kind === "needsAttention";
  const years = plan.yearsToRetirement;
  const run = "successRate" in reading.simulated ? reading.simulated : null;
  return {
    kind: "answer",
    light: failure ? "red" : simulationShort ? "yellow" : "green",
    answer: text,
    notes: [
      plan.retired
        ? `Retired since ${plan.retirementYear}`
        : years === 0
          ? `Retiring in ${plan.retirementYear}`
          : `Retiring in ${plan.retirementYear}, ${years} year${years === 1 ? "" : "s"} from now`,
      ...(simulationShort && run
        ? [`Simulated success ${formatSuccessPercent(run.successRate)}`]
        : []),
    ],
    ...(failure
      ? { href: focusHref({ topic: "projectionYear", year: failure.year }) }
      : {}),
  };
}

export function independenceAnswer(
  r: MilestoneResult | undefined,
  notConfigured: ProjectionNotConfigured | null,
): Answer {
  if (!r) return projectionNeeds(notConfigured);
  if (r.status === "covered")
    return { kind: "answer", light: "green", answer: r.headline, notes: [] };
  if (r.value?.kind !== "percent")
    return notConfigured
      ? projectionNeeds(notConfigured)
      : { kind: "needs", needs: r.headline };
  return {
    kind: "answer",
    light: checkupStatus(r),
    answer: r.short,
    notes: r.note ? [r.note] : [],
    href: focusHref({ topic: "milestone", milestoneId: "fi" }),
  };
}
