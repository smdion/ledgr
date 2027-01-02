/** What the Levels of Wealth card says of wealthLevels' facts and of the nine FOO steps. */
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

export type StepState = "done" | "open" | "underWay" | "notNow";
export const STEP_STATE_LABELS: Record<StepState, string> = {
  done: "Done",
  open: "Open",
  underWay: "Under way",
  notNow: "Not now",
};

export const WEALTH_LEVELS_SOURCE =
  "Level names: The Money Guy Show. Level 4 uses their test; Ledgr chose the others. Step zero is generosity. The Bogleheads' investing order is much the same, and they stress it's a guide, not a rule.";

const NO_PAY = "No pay";

const dollars = (amount: number) => formatCurrency(amount, 0);
/** Rounded down, so a figure just short of its target never reads as there: 1.96 is "1.9". */
const upToOneDecimal = (value: number) =>
  String(Math.floor(Number((value * 10).toFixed(6))) / 10);
const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
const nameOf = (level: WealthLevel) => WEALTH_LEVELS[level - 1]!.name;

/** What a step or a level reads: the input, its results, the levels judged from them. */
export type CardFacts = {
  input: MilestoneInput;
  results: readonly MilestoneResult[];
  levels: WealthLevels;
};

const thisYear = (input: MilestoneInput) => input.years.at(-1)!;
/** No pay today, and the plan has none from its first year on: retired, not a paycheck to enter. */
const isRetired = (input: MilestoneInput) =>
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

/** The line at the top: the level, and where the next dollar goes. */
export function levelHeadline({ results, levels }: CardFacts): {
  title: string;
  nextDollar: string;
} {
  const { level, met, currentStep } = levels;
  return {
    title:
      level !== 0
        ? `Level ${level}: ${nameOf(level)}`
        : met[1] === null
          ? MILESTONE_STATUS_LABELS.unknown
          : "Not at level 1 yet",
    nextDollar:
      currentStep !== null
        ? `Next dollar: step ${currentStep}, ${stepTitle(stepResult(results, currentStep))}`
        : level === 5
          ? "No step left to do"
          : "No step is open",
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

/** What closes level 2's gaps, in step order. */
function strategyWords({ input, results }: CardFacts): string {
  const { fund } = strategyGaps(input);
  const high = highInterestDebts(input.debts ?? []);
  const isOpen = (step: number) =>
    stepResult(results, step).status === "behind";
  const actions = [
    isOpen(2)
      ? `get the full employer match (${matchMissed(results)} a year)`
      : null,
    isOpen(3)
      ? high.length === 1 && high[0]!.kind === "credit_card"
        ? `pay off the ${debtBalance(input)} card`
        : `pay off the ${debtBalance(input)} of high-interest debt`
      : null,
    fund && fund.gap > 0
      ? `add ${dollars(fund.gap)} to the emergency fund`
      : null,
    stepResult(results, 4).status === "unknown"
      ? stepResult(results, 4).headline.replace(/^S/, "s")
      : null,
  ].filter((action) => action !== null);
  return `${capitalized(actions.join(", then "))}.`;
}

function securityWords({ input, levels }: CardFacts): string | null {
  const test = securityTest(input, thisYear(input));
  if (!test) return null;
  return [
    test.growthBeatsSaving
      ? null
      : `At ${dollars(test.needed)} invested, a year of growth at ${formatPercent(MONEY_GUY_NAPKIN_RETURN)} matches the ${dollars(test.saved)} you save.`,
    test.savesEnough
      ? null
      : `Level 3 needs you to save at least ${formatSavingsRate(SECURITY_SAVINGS_RATE)} of gross pay. You save ${formatSavingsRate(test.rate)}.`,
    levels.currentStep !== null
      ? `Step ${levels.currentStep} is where the next dollar goes.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The way to the next level; null at the last one. */
export function nextLevelWords(facts: CardFacts): {
  title: string;
  toGo: string | null;
  progress: number | null;
  how: string;
} | null {
  const { input, levels } = facts;
  const next = levels.next;
  if (!next) return null;
  const now = thisYear(input);
  const how = (): string | null => {
    switch (next.level) {
      case 1:
        return input.budgetLeft == null
          ? null
          : `Your budget is ${dollars(-input.budgetLeft)} a month more than your take-home pay.`;
      case 2:
        return strategyWords(facts);
      case 3:
        return securityWords(facts);
      case 4: {
        const target = prodigiousNetWorth(now);
        return target === null
          ? null
          : `${dollars(now.netWorth)} of a ${dollars(target)} net worth target.`;
      }
      case 5:
        return next.toGo === null || input.fiTarget === null
          ? null
          : `${dollars(now.liquid)} of a ${dollars(input.fiTarget)} FI target.`;
    }
  };
  return {
    title: `To level ${next.level}, ${nameOf(next.level)}`,
    toGo: next.toGo
      ? `${dollars(next.toGo.amount)}${next.toGo.per === "month" ? " a month" : ""} to go`
      : null,
    progress: next.progress,
    // With nothing to measure, what the test is missing.
    how: how() ?? `${levelFigure(next.level, facts)}.`,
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
      return input.efundMonths === null ? short : efundCover(input.efundMonths);
    case 5:
    case 6:
      return limitWords(r);
    case 7:
      return value && target
        ? `${formatSavingsRate(value.amount)} of ${formatSavingsRate(target.amount)}`
        : short;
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

/** One step's cell. */
export function stepCell(
  step: number,
  facts: CardFacts,
): { title: string; state: StepState; text: string; isCurrent: boolean } {
  const { results, levels } = facts;
  const r = stepResult(results, step);
  const isCurrent = levels.currentStep === step;
  const cell = (state: StepState, text = stepFigure(step, facts)) => ({
    title: stepTitle(r),
    state,
    text,
    isCurrent,
  });
  if (r.status === "reached") return cell("done");
  if (step > 4 && laterWaits(levels)) return cell("notNow", "Later");
  if (r.status === "unknown") return cell("notNow");
  if (step === 6 && stepResult(results, 5).status === "behind")
    return cell("notNow", "After step 5");
  // Steps 1 to 4 are done or open. A later one fills up over time, unless nothing measures it (a
  // debt that never pays off).
  return r.status === "behind" && (step <= 4 || r.progress === null)
    ? cell("open")
    : cell("underWay");
}
