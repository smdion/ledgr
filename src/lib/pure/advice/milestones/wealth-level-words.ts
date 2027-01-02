/** What the Levels of Wealth and Financial Order of Operations cards say of wealthLevels' facts and
 *  of the nine FOO steps. */
import {
  EMERGENCY_FUND_MONTHS,
  FOO_LAST_STEP,
  LIMIT_FILLED_TOLERANCE,
  MONEY_GUY_NAPKIN_RETURN,
  SECURITY_SAVINGS_RATE,
  WEALTH_LEVELS,
  type WealthLevel,
} from "@/lib/config/milestones";
import { MILESTONE_STATUS_LABELS } from "@/lib/config/display-labels";
import { highInterestDebts } from "@/lib/pure/advice/milestones/financial-order-of-operations";
import type {
  MilestoneInput,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones.types";
import { prodigiousNetWorth } from "@/lib/pure/advice/milestones/wealth";
import {
  milestoneById,
  securityTest,
  strategyGaps,
  type WealthLevels,
} from "@/lib/pure/advice/milestones/wealth-levels";
import {
  formatCurrency,
  formatPercent,
  formatSavingsRate,
} from "@/lib/utils/format";
import { formatList } from "@/lib/utils/format-list";

type StepState = "done" | "open" | "underWay" | "notNow";
/** Said before the figure of a step that isn't done; a check says the done ones. */
const STEP_STATE_LABELS: Record<Exclude<StepState, "done">, string> = {
  open: "Open",
  underWay: "Under way",
  notNow: "Not now",
};

export const FOO_SOURCE =
  "Step zero is generosity. The Bogleheads' investing order is much the same, and they stress it's a guide, not a rule.";
export const WEALTH_LEVELS_SOURCE =
  "Level names: The Money Guy Show. Level 4 uses their test; Ledgr chose the others.";

/** The steps in order, 1 to the last. */
export const FOO_STEPS: readonly number[] = Array.from(
  { length: FOO_LAST_STEP },
  (_, i) => i + 1,
);

export const NO_PAY = "No pay";

const dollars = (amount: number) => formatCurrency(amount, 0);
/** Rounded down, so a figure just short of its target never reads as there: 1.96 is "1.9". */
const upToOneDecimal = (value: number) =>
  String(Math.floor(Number((value * 10).toFixed(6))) / 10);
const nameOf = (level: WealthLevel) => WEALTH_LEVELS[level - 1]!.name;

/** What a step or a level reads: the input, its results, the levels judged from them. */
export type CardFacts = {
  input: MilestoneInput;
  results: readonly MilestoneResult[];
  levels: WealthLevels;
};

const thisYear = (input: MilestoneInput) => input.years.at(-1)!;
/** No pay today, and the plan has none from its first year on: retired, not a paycheck to enter. */
export const isRetired = (input: MilestoneInput) =>
  thisYear(input).grossIncome === null &&
  input.projection?.years[0]?.salary === null;
const stepResult = (results: readonly MilestoneResult[], step: number) =>
  results.find((r) => r.id === `foo${step}`)!;
/** "5 · Roth IRA & HSA" without its number. */
const stepTitle = (r: MilestoneResult) => r.title.replace(/^\d+\s*·\s*/, "");

const efundCover = (months: number) =>
  `${upToOneDecimal(months)} of ${EMERGENCY_FUND_MONTHS.min} months`;
/** The match missed a year, of a step 2 that is behind: it always has its impact. */
const matchMissed = (results: readonly MilestoneResult[]) =>
  dollars(stepResult(results, 2).impact!.amount);
const debtBalance = (input: MilestoneInput) =>
  dollars(strategyGaps(input).debt);

/** Before level 2 with one of its steps open, everything after it waits. */
const laterWaits = ({ level, openEarlySteps }: WealthLevels) =>
  level < 2 && openEarlySteps.length > 0;

/** The line at the top: the level the household is at. */
export function levelHeadline({ levels: { level, met } }: CardFacts): string {
  if (level !== 0) return `Level ${level}: ${nameOf(level)}`;
  return met[1] === null
    ? MILESTONE_STATUS_LABELS.unknown
    : "Not at level 1 yet";
}

/** The line over the steps: how many are done, and where the next dollar goes (null: no step is
 *  behind). */
export function stepsHeadline({ results, levels }: CardFacts): {
  done: string;
  nextDollar: string | null;
} {
  const done = FOO_STEPS.filter(
    (step) => stepResult(results, step).status === "reached",
  ).length;
  const { currentStep } = levels;
  return {
    done: `${done} of ${FOO_LAST_STEP} steps done`,
    nextDollar:
      currentStep === null
        ? null
        : `Next dollar: step ${currentStep}, ${stepTitle(stepResult(results, currentStep))}`,
  };
}

/** The figure under a level's name, against its own test. */
function levelFigure(
  level: WealthLevel,
  { input, results, levels }: CardFacts,
): string {
  switch (level) {
    case 1: {
      const left = input.budgetLeft;
      if (left == null) {
        if (!isRetired(input)) return "Needs a paycheck and a budget";
        // An FI target that can't be judged is one with no budget to size it.
        return milestoneById(results, "fi").value === null
          ? "Needs a budget"
          : NO_PAY;
      }
      return left >= 0
        ? `${dollars(left)} a month left over`
        : `${dollars(-left)} a month short`;
    }
    case 2: {
      const open = levels.openEarlySteps.map(String);
      if (open.length === 1) return `Step ${open[0]} is open`;
      if (open.length > 1) return `Steps ${formatList(open)} open`;
      return input.efundMonths === null
        ? milestoneById(results, "foo4").headline
        : `${upToOneDecimal(input.efundMonths)} months in cash`;
    }
    case 3: {
      const test = securityTest(input, thisYear(input));
      if (!test)
        return isRetired(input)
          ? NO_PAY
          : milestoneById(results, "foo7").headline;
      if (!test.growthBeatsSaving)
        return `${formatPercent(test.growthProgress)} of the way`;
      return test.savesEnough
        ? "Growth beats saving"
        : `Saving ${formatSavingsRate(test.rate)} of ${formatSavingsRate(SECURITY_SAVINGS_RATE)}`;
    }
    case 4: {
      const { value, target, headline } = milestoneById(
        results,
        "wealthFormula",
      );
      if (!value || !target) return isRetired(input) ? NO_PAY : headline;
      return `${upToOneDecimal(value.amount)}× of ${target.amount}×`;
    }
    case 5: {
      const { value, headline } = milestoneById(results, "fi");
      return value ? `${formatPercent(value.amount)} of FI target` : headline;
    }
  }
}

/** The milestones whose history says when a level's own test was first met. */
const LEVEL_MILESTONE = { 4: "wealthFormula", 5: "fi" } as const;

/** One level's cell. */
export function levelCell(
  level: WealthLevel,
  facts: CardFacts,
): { met: boolean; isHere: boolean; text: string } {
  const { levels, results } = facts;
  const here = levels.level;
  const isHere = level === here;
  // The last level stands for the ones under it; an open early step is still named.
  if (here === 5 && level < 5 && !(level === 2 && levels.met[2] === false))
    return { met: true, isHere, text: `Covered by level ${here}` };
  const met = levels.met[level] === true;
  const first =
    level > here && (level === 4 || level === 5)
      ? milestoneById(results, LEVEL_MILESTONE[level]).reachedYear
      : null;
  if (first !== null)
    return {
      met,
      isHere,
      text: `${levelFigure(level, facts)} · First reached ${first}`,
    };
  return {
    met,
    isHere,
    text:
      level > 2 && !met && laterWaits(levels)
        ? "Not yet"
        : levelFigure(level, facts),
  };
}

/** One thing a level asks for, with what the household has now. */
type Need = {
  met: boolean;
  text: string;
  /** Only an amount to reach: time and growth close it, not an action. */
  isAmount?: true;
};

/** Level 2's needs: the steps that lead to it. Only a step that is behind holds the level back, and
 *  the emergency fund, which has to be known to be full. */
function strategyNeeds(facts: CardFacts): Need[] {
  const { input, results } = facts;
  const { fund } = strategyGaps(input);
  /** `behind` is only worded for a step that is: its figures are known then. */
  const need = (step: number, ask: string, behind: () => string): Need[] => {
    const { status } = stepResult(results, step);
    if (status === "reached") return [{ met: true, text: ask }];
    if (status === "behind")
      return [{ met: false, text: `${ask} ${behind()}` }];
    return step === 4
      ? [{ met: false, text: `${ask} ${stepFigure(step, facts)}.` }]
      : [];
  };
  return [
    // A box to tick: it is never behind.
    ...need(1, "Cover your deductibles.", () => ""),
    ...need(
      2,
      "Get the full employer match.",
      () => `You're missing ${matchMissed(results)} a year.`,
    ),
    ...need(
      3,
      "Pay off high-interest debt.",
      () => `You owe ${debtBalance(input)}.`,
    ),
    ...need(
      4,
      `Keep ${EMERGENCY_FUND_MONTHS.min} months in the emergency fund.`,
      () => {
        const cover = upToOneDecimal(input.efundMonths!);
        return `You have ${cover} ${cover === "1" ? "month" : "months"}.${fund ? ` Add ${dollars(fund.gap)}.` : ""}`;
      },
    ),
  ];
}

/** What a level asks for. With a figure missing, its row says what is missing. */
function levelNeeds(level: WealthLevel, facts: CardFacts): Need[] {
  const { input } = facts;
  const now = thisYear(input);
  const missing = `${levelFigure(level, facts)}.`;
  switch (level) {
    case 1: {
      const left = input.budgetLeft;
      return [
        {
          met: false,
          text: `Have take-home pay cover your budget. ${left == null ? missing : `Your budget is ${dollars(-left)} a month more than your take-home pay.`}`,
        },
      ];
    }
    case 2:
      return strategyNeeds(facts);
    case 3: {
      const test = securityTest(input, now);
      const save = `Save at least ${formatSavingsRate(SECURITY_SAVINGS_RATE)} of gross pay.`;
      if (!test) return [{ met: false, text: `${save} ${missing}` }];
      return [
        {
          met: test.savesEnough,
          text: `${save} ${test.savesEnough ? "You do." : `You save ${formatSavingsRate(test.rate)}.`}`,
        },
        {
          met: test.growthBeatsSaving,
          isAmount: true,
          text: `Have ${dollars(test.needed)} in accounts and cash. ${
            test.growthBeatsSaving
              ? "You do."
              : `You have ${dollars(now.liquid)}.`
          } That's where your investments save harder than you: at Money Guy's ${formatPercent(MONEY_GUY_NAPKIN_RETURN)} a year, they'd earn the ${dollars(test.saved)} ${test.hasEmployerMoney ? "you and your employers" : "you"} put in.`,
        },
      ];
    }
    case 4: {
      const target = prodigiousNetWorth(now);
      return [
        target === null
          ? { met: false, text: missing }
          : {
              met: false,
              isAmount: true,
              text: `Have a net worth of ${dollars(target)}, twice Money Guy's formula for your age and income. You have ${dollars(now.netWorth)}.`,
            },
      ];
    }
    case 5:
      return [
        !input.fiTarget
          ? { met: false, text: missing }
          : {
              met: false,
              isAmount: true,
              text: `Have your FI target of ${dollars(input.fiTarget)} invested. You have ${dollars(now.liquid)}.`,
            },
      ];
  }
}

/** The way to the next level; null at the last one. */
export function nextLevelWords(facts: CardFacts): {
  title: string;
  toGo: string | null;
  progress: number | null;
  needs: Need[];
  /** What to do about it, under the list. */
  closing: string | null;
} | null {
  const { input, levels } = facts;
  const next = levels.next;
  if (!next) return null;
  const needs = levelNeeds(next.level, facts);
  const isOnTrack =
    securityTest(input, thisYear(input))?.savesEnough === true &&
    needs.every((need) => need.met || need.isAmount);
  return {
    title: `To level ${next.level}, ${nameOf(next.level)}`,
    toGo: next.toGo
      ? `${dollars(next.toGo.amount)}${next.toGo.per === "month" ? " a month" : ""} to go`
      : null,
    progress: next.progress,
    needs,
    closing:
      levels.currentStep !== null
        ? `Step ${levels.currentStep} is where the next dollar goes.`
        : isOnTrack
          ? "Your saving is on track. Time and growth do the rest."
          : null,
  };
}

const COUNT_WORDS = ["", "One", "Two", "Three", "Four"] as const;

/** From level 3 on, the early steps still open; null with none. */
export function earlyGapWords(facts: CardFacts): string | null {
  const { input, results, levels } = facts;
  const { level, openEarlySteps } = levels;
  if (level < 3 || openEarlySteps.length === 0) return null;
  const words = (step: number) =>
    step === 2
      ? `you're missing ${matchMissed(results)} a year of employer match`
      : step === 3
        ? `${debtBalance(input)} of high-interest debt`
        : `${stepFigure(step, facts)} in the emergency fund`;
  const count = openEarlySteps.length;
  return [
    `${COUNT_WORDS[count]} early ${count === 1 ? "step is" : "steps are"} still open.`,
    ...openEarlySteps.map((step) => `Step ${step}: ${words(step)}.`),
  ].join(" ");
}

/** A step that reads "$4,500 of $7,500", or "Filled". */
function limitWords({ status, value, target, short }: MilestoneResult) {
  if (!value || !target) return short;
  if (status !== "reached")
    return `${dollars(value.amount)} of ${dollars(target.amount)}`;
  // Step 6 is also done at 25% before its limits are filled.
  return value.amount >= target.amount * LIMIT_FILLED_TOLERANCE
    ? "Filled"
    : short;
}

/** The figure under a step's name. */
function stepFigure(step: number, { input, results }: CardFacts): string {
  const r = stepResult(results, step);
  const { status, value, target, short } = r;
  // The steps that read pay: 2, 5, 6 and 7.
  if (
    status === "unknown" &&
    [2, 5, 6, 7].includes(step) &&
    thisYear(input).grossIncome === null
  )
    return NO_PAY;
  switch (step) {
    case 2:
      if (!value) return short;
      return status === "behind"
        ? `${matchMissed(results)} a year missed`
        : `${dollars(value.amount)} a year`;
    case 3: {
      if (status === "reached") return "None";
      if (status === "unknown") return short;
      const [only, ...others] = highInterestDebts(input.debts ?? []);
      return only && others.length === 0 && only.rate !== null
        ? `${dollars(only.balance)} at ${formatPercent(only.rate, 1).replace(".0%", "%")}`
        : debtBalance(input);
    }
    case 4:
      if (input.efundMonths === null) return short;
      return status === "reached"
        ? `${upToOneDecimal(input.efundMonths)} months (goal ${EMERGENCY_FUND_MONTHS.min})`
        : efundCover(input.efundMonths);
    case 5:
    case 6:
      return limitWords(r);
    case 7: {
      if (!value || !target) return short;
      const [rate, goal] = [value, target].map((v) =>
        formatSavingsRate(v.amount),
      );
      return status === "reached"
        ? `${rate} (goal ${goal})`
        : `${rate} of ${goal}`;
    }
    case FOO_LAST_STEP:
      // The mortgage is the last debt to go, or one of them.
      return status === "onTrack" &&
        input.mortgage?.payoffYear != null &&
        input.mortgage.payoffYear === r.expectedYear
        ? `Mortgage, ${r.expectedYear}`
        : short;
    default:
      return short;
  }
}

/** One step's row. */
export function stepCell(
  step: number,
  facts: CardFacts,
): {
  result: MilestoneResult;
  title: string;
  state: StepState;
  /** Its figure, after where it stands unless it is done. */
  text: string;
  isCurrent: boolean;
} {
  const { results, levels } = facts;
  const r = stepResult(results, step);
  const cell = (state: StepState, text: string) => ({
    result: r,
    title: stepTitle(r),
    state,
    text,
    isCurrent: levels.currentStep === step,
  });
  const notDone = (
    state: Exclude<StepState, "done">,
    figure = stepFigure(step, facts),
  ) => cell(state, `${STEP_STATE_LABELS[state]} · ${figure}`);
  if (r.status === "reached") return cell("done", stepFigure(step, facts));
  if (step > 4 && laterWaits(levels)) return cell("notNow", "Later");
  if (r.status === "unknown") return notDone("notNow");
  if (step === 6 && stepResult(results, 5).status === "behind")
    return notDone("notNow", "After step 5");
  // Steps 1 to 4 are done or open. A later one fills up over time, unless nothing measures it (a
  // debt that never pays off).
  return r.status === "behind" && (step <= 4 || r.progress === null)
    ? notDone("open")
    : notDone("underWay");
}
