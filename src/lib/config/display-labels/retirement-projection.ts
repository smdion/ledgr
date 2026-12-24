// Retirement projection labels: the projected brokerage, the table's notes (household
// draw, pay left out, no raise rate, a budget typed too early), salary cell and unowned
// contribution line, the bridge's sources, an unmatched lump sum and the Simulation's figures.
import {
  DEFAULT_SIMULATION_INFLATION_RISK,
  SHORTFALL_MATERIALITY,
  SIMULATION_DEFAULT_TRIALS,
  type SimulationPresetKey,
} from "@/lib/constants";
import { STRESS_GROWTH_SHIFT } from "@/lib/config/rosy-assumptions";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { SS_CLAIMING_AGES } from "@/lib/config/social-security";
import { WITHDRAWAL_STRATEGY_NAMES } from "@/lib/config/withdrawal-strategy-names";
import { YEAR_WITHDRAWAL_LABEL } from "./withdrawal";
import type { BudgetUse } from "@/lib/config/withdrawal-strategies";
import {
  SIMULATION_PRESET_LABELS,
  pickHasNoMixOfItsOwn,
} from "./glide-path-names";
import { RAISE_WORDS } from "./spending-raise";
import { NO_RAISE_WORDS } from "./strategy-spending";
import { formatList } from "@/lib/utils/format-list";
import { formatPercent } from "@/lib/utils/percent";

export { SIMULATION_PRESET_LABELS, glidePathName } from "./glide-path-names";
export { RAISE_WORDS, spendingRaiseText } from "./spending-raise";

/** A mix's stock share at the household's age, 0–100 from the mix's data. */
export const stocksNowText = (stockPercent: number) =>
  `${Math.round(stockPercent)}% stocks now`;

/** A glide path's name with its stock share, e.g. "Balanced · 63% stocks now". A null share (no
 *  class mapped) gives the name alone, and so does a pick with no mix of its own (Money Guy). */
export const glidePathStocksText = (
  key: SimulationPresetKey,
  stockPercent: number | null,
) =>
  stockPercent === null || pickHasNoMixOfItsOwn(key)
    ? SIMULATION_PRESET_LABELS[key]
    : `${SIMULATION_PRESET_LABELS[key]} · ${stocksNowText(stockPercent)}`;

const STRESS_SHIFT_POINTS = Math.round(STRESS_GROWTH_SHIFT * 100);

/** Projection Health's two stress rows, by key: each moves the profile's growth rate by
 *  `STRESS_GROWTH_SHIFT`. */
export const STRESS_SCENARIO_LABELS = {
  weak: "Weak markets",
  strong: "Strong markets",
} as const;

/** What a stress row asks, as its tooltip line under the label. */
export const STRESS_SCENARIO_DESCRIPTIONS = {
  weak: `Your growth rate ${STRESS_SHIFT_POINTS} points lower at every age. Asks: what if markets disappoint?`,
  strong: `Your growth rate ${STRESS_SHIFT_POINTS} points higher at every age. Asks: what if markets do better?`,
} as const;

/** The Simulation's figures the methodology pages state, read from the constants that set
 *  them. `shortfallFloor`: a year's shortfall counts as unmet need only above it. */
export const SIMULATION_METHOD_FIGURES = {
  presets: SIMULATION_PRESET_LABELS,
  trials: String(SIMULATION_DEFAULT_TRIALS),
  inflationSpread: `${Math.round(DEFAULT_SIMULATION_INFLATION_RISK.stdDev * 1000) / 10}%`,
  shortfallFloor: `$${SHORTFALL_MATERIALITY.minimum} or ${Math.round(SHORTFALL_MATERIALITY.shareOfNeed * 100)}% of the year's need`,
} as const;

/** The projection-only retirement brokerage the engine declares when the
 *  household has no Retirement brokerage (engine/opening-state.ts). */
export const PROJECTED_RETIREMENT_BROKERAGE_LABEL =
  "Retirement brokerage (projected)";

/** The household facts a retirement year's withdrawal total names beside
 *  one person's draws under a person filter. */
export const HOUSEHOLD_DRAW_NOTE = {
  tax: "Household tax on its draws",
  short: "The household drew less than its target",
  others:
    "Social Security, RMD, unmet need, budget and lump sums here are the household's",
} as const;

/** The projection table's salary cell in a retirement year: no pay, a split
 *  year's work-months pay, or that pay under a person filter when the
 *  engine doesn't keep it per person. */
export const RETIREMENT_SALARY_TOOLTIP = {
  none: "No salary income during retirement",
  workPay: "Pay for the work months, not drawn for spending",
  notByPerson: "This year's work pay isn't split by person",
} as const;

/** A contribution tooltip's line naming no owner, by its account type: "Employee" only where
 *  the type has an employer side, a payroll plan's. */
export const ownContributionLabel = (type: { isPayrollDeductible: boolean }) =>
  type.isPayrollDeductible ? "Employee" : "Contributions";

/** Why a lump sum picks no single account, by the engine's reason. */
const UNRESOLVED_LUMP_SUM_REASON = {
  accountGone: (name?: string) =>
    name ? `its saved account "${name}" is gone` : "its saved account is gone",
  nameMatchesNone: (name?: string) => `no account is named "${name}"`,
  nameMatchesSeveral: (name?: string) => `several accounts are named "${name}"`,
} as const;

/** The Retirement page's note on a lump sum that picks no single account:
 *  the lump sum, why, and the accounts that share it by balance. `shown`
 *  holds the formatted amount and the accounts' labels (tax side: two-sided types). */
export function unresolvedLumpSumNote(
  lumpSum: {
    year: number;
    reason: keyof typeof UNRESOLVED_LUMP_SUM_REASON;
    targetAccountName?: string;
    label?: string;
  },
  shown: {
    amount: string;
    typeLabel: string;
    sideLabel: string | null;
    parentLabel: string;
  },
): string {
  const named = lumpSum.label ? `Lump sum "${lumpSum.label}"` : "A lump sum";
  const why = UNRESOLVED_LUMP_SUM_REASON[lumpSum.reason](
    lumpSum.targetAccountName,
  );
  const type = shown.sideLabel
    ? `${shown.sideLabel} ${shown.typeLabel}`
    : shown.typeLabel;
  return `${named} of ${shown.amount} in ${lumpSum.year} matches no single account: ${why}. It is shared by balance among the ${type} accounts in ${shown.parentLabel}.`;
}

/** The note on year 0 when it is the retirement year and paid, but no job ends in it
 *  (the row's `payLeftOut`). */
export const PAY_LEFT_OUT_NOTE =
  "No job ends this year, so Ledgr treats this whole year as retired and leaves out this year's pay. To split the year, set the job's end date.";

/** Why a Retirement budget read isn't the one its Retirement Profile chose: its picked Budget
 *  Profile is gone, or its saved column or amount can't be read. */
export type RetirementBudgetIssue =
  "profile_gone" | "column_unreadable" | "amount_unreadable";

/** The projection's note when the Retirement budget names a deleted Budget Profile. A run's notes
 *  are in its cache key and its cached result, so they name who takes a step, for any reader. */
export const GONE_RETIREMENT_BUDGET_PROFILE_NOTE =
  "The Budget Profile picked for the Retirement budget no longer exists, so retirement spends today's Budget. An admin can pick a Budget Profile or type an amount for the Retirement budget.";

/** The projection's note for a Retirement budget issue, naming the Retirement Profile. */
export function retirementBudgetIssueNote(
  issue: RetirementBudgetIssue,
  profileName: string | undefined,
) {
  if (issue === "profile_gone") return GONE_RETIREMENT_BUDGET_PROFILE_NOTE;
  const [part, reads] =
    issue === "column_unreadable"
      ? ["column", "this uses the active column"]
      : ["amount", "this spends the budget's lines"];
  return `The Retirement budget ${part} saved in Retirement Profile "${profileName}" can't be read, so ${reads}. An admin can set it again on ${RETIREMENT_PROFILE_PLACE}.`;
}

/** A raise rate with none stored, where a screen shows the rate. */
export const RAISE_RATE_NOT_SET = "Not set";

/** A Social Security amount with none stored, where a screen shows the amount. */
export const SOCIAL_SECURITY_NOT_SET = "Not set";

/** What the spending raise grows under every strategy. */
const RAISE_GROWS_BUDGET = `Under every strategy it grows the Retirement budget that "vs budget" measures against.`;

/** A strategy whose spending skips the raise: how it grows instead, and the budget it grows. */
const noRaiseHelp = (
  strategyLabel: string,
  use: Exclude<BudgetUse, "year_one_and_later">,
) =>
  `${strategyLabel}'s spending ${NO_RAISE_WORDS[use]}, not by this raise. ${RAISE_GROWS_BUDGET}`;

/** The spending raise's help for the running strategy: how its spending meets inflation by the
 *  raise, with the plan's rate, or how it grows spending instead; then the budget it grows. */
export const spendingRaiseHelp = (
  inflation: number,
  strategyLabel: string,
  use: BudgetUse,
) =>
  use === "year_one_and_later"
    ? `Your retirement spending grows by this much each year, in dollars, in place of inflation. Below inflation (${formatPercent(inflation, 2)}), your buying power falls each year; Follow inflation keeps it level. In the Simulation it moves with each year's inflation draw, so the gap holds. Typical: at or a little below inflation. ${RAISE_GROWS_BUDGET}`
    : noRaiseHelp(strategyLabel, use);

/** The Spending raise chip's tip: spendingRaiseHelp, short for a strategy on the raise. */
export const spendingRaiseChipTip = (strategyLabel: string, use: BudgetUse) =>
  use === "year_one_and_later"
    ? "How much spending grows each year once you retire, in place of Inflation. Below Inflation, buying power falls each year."
    : noRaiseHelp(strategyLabel, use);

/** Inflation's middle range of yearly draws in a Simulation run: the rate ± one spread. */
export const inflationRangeText = (inflation: number, spread: number) =>
  `2 years in 3: ${formatPercent(inflation - spread, 1)}–${formatPercent(inflation + spread, 1)}`;

/** The panel on the Retirement Projection and Roth & conversions that lists the active
 *  Retirement Profile's own settings, under its name, in three labelled rows. */
export const PROFILE_PANEL_LABELS = {
  title: "Profile",
  /** Each chip saves as it is edited: no draft, no Save. */
  why: {
    viewing: "your saved settings",
    editing: "your saved settings; each change saves at once",
  },
  rows: { when: "When", spending: "Spending", growth: "Growth" },
  /** Each person's age chips, by the field each edits. */
  ages: {
    retirementAge: {
      label: "Retire",
      tip: "The age each person stops working. Withdrawals start when the last person with a job stops.",
    },
    endAge: {
      label: "Through",
      tip: "The age your money must last to. The plan runs until everyone has reached theirs. A later age is safer.",
    },
    ssStartAge: {
      label: "SS Start Age",
      tip: `The age each benefit starts, ${SS_CLAIMING_AGES.min} to ${SS_CLAIMING_AGES.max}. With a PIA set, a later start pays more. Without one, your typed amount isn't adjusted for age.`,
    },
  },
  tips: {
    socialSecurity: `Monthly benefit in today's dollars, from ssa.gov. It grows with Inflation. With a PIA set on ${RETIREMENT_PROFILE_PLACE}, the PIA sets the benefit instead.`,
    strategy: `How each year's spending is set. ${WITHDRAWAL_STRATEGY_NAMES.fixed.label} spends your Retirement budget, grown by the Spending raise. Each other strategy sets spending by its own rule: a cut after losses, a share of your balance, or a step down with age.`,
    inflation:
      "Prices rise this much a year: spending, tax brackets and Social Security grow with it. A Spending raise replaces it for the Retirement budget. The Simulation draws each year's rate around it.",
  },
} as const;

/** The fixed-return Projection's name, beside the Simulation's: every screen, note and chat
 *  meaning names it with these. Inside a sentence it is `THE_FIXED_RETURN_PLAN`. */
export const FIXED_RETURN_PLAN = "Fixed-return plan";
export const THE_FIXED_RETURN_PLAN = "the fixed-return plan";
/** A fixed-return figure under a simulated one, named for the Growth rates it grows at. */
export const fixedReturnFigure = (amount: string) =>
  `${FIXED_RETURN_PLAN} (your growth rates): ${amount}`;

/** The answers a reading weighs, by basis, as the chat's fixed answer names them beside a
 *  label the two share ("End Balance (Simulation)"). */
export const ANSWER_NAMES: Readonly<Partial<Record<string, string>>> = {
  fixedReturns: FIXED_RETURN_PLAN,
  simulation: "Simulation",
};

/** Where each example run ends among the Simulation's runs: the year box's names and the
 *  Example runs help both read these. */
const RUN_ENDS = {
  low: "near the bottom tenth",
  middle: "in the middle",
  high: "near the top tenth",
} as const;

/** A Projection year's figures and rate table, as the chart's year box names them.
 *  "Your rate" is the plan's rate; "Sim. median" is the Simulation's median draw that year. */
export const YEAR_READING_LABELS = {
  simMedian: "Sim. median",
  withdrawal: YEAR_WITHDRAWAL_LABEL,
  fixedReturnPlan: FIXED_RETURN_PLAN,
  yourRate: "Your rate",
  rates: {
    return: "Return",
    inflation: "Inflation",
    salaryRaise: RAISE_WORDS.salary,
    spendingRaise: `${RAISE_WORDS.spending} ${RAISE_WORDS.inPlaceOfInflation}`,
  },
  exampleRuns: {
    low: `Example run: ${RUN_ENDS.low}`,
    middle: `Example run: ends ${RUN_ENDS.middle}`,
    high: `Example run: ${RUN_ENDS.high}`,
  },
} as const;

/** A year reading before any Simulation run for today's saved settings. */
export const YEAR_READING_NOT_RUN =
  "The Simulation hasn't run for today's saved settings, so this year has only the fixed-return plan; the Retirement page's Run button runs it";

/** The chart toolbar's lenses: the fixed-return bars' switch, and what the Balance chart's
 *  Example runs switch draws. */
export const CHART_LENSES = {
  fixedReturn: FIXED_RETURN_PLAN,
  runsHelp: `Draws three real Simulation runs: one ending ${RUN_ENDS.low} of runs, the one ending ${RUN_ENDS.middle} and one ${RUN_ENDS.high}. Each is one possible path, not a forecast. Point at a legend entry to pick one out.`,
  incomeHelp:
    "Shows the year's withdrawal from retirement accounts, before tax, and Social Security income for each retirement year. Both are on their own axis to the right, separate from the account balances the bars show. They are your strategy's real computed numbers, not estimates.",
} as const;

/** Names the share of Simulation runs whose return in a year was below zero. */
export const LOST_MONEY_LABEL = "Runs with a negative return";
/** That share in one year, as the year hover says it. */
export const lostMoneyText = (year: number, share: number) =>
  `${LOST_MONEY_LABEL} in ${year}: ${formatPercent(share, 0)}`;

/** The note for a person with no raise rate stored: their pay grows by none. */
export const missingRaiseRateNote = (name: string) =>
  `${name} has no pre-retirement raise set in this retirement profile, so their pay doesn't grow. An admin can set it on ${RETIREMENT_PROFILE_PLACE}.`;

/** The note for a person with no Social Security amount or PIA stored: they get no benefit of their own. */
export const missingSocialSecurityNote = (name: string) =>
  `${name} has no Social Security benefit set in this retirement profile, so the projection counts no benefit of their own. An admin can set it on the Retirement page.`;

/** The note for budget figures typed for years before the projection's first year: it never
 *  spends them. */
export const pastTypedBudgetNote = (
  years: readonly number[],
  firstYear: number,
) =>
  years.length === 1
    ? `The budget typed for ${years[0]} comes before this projection starts in ${firstYear}, so the projection doesn't spend it. To count it, an admin can type it for ${firstYear} or later.`
    : `The budgets typed for ${formatList(years.map(String))} come before this projection starts in ${firstYear}, so the projection doesn't spend them. To count them, an admin can type them for ${firstYear} or later.`;

/** Where penalty-free money sits at the start of the retirement bridge
 *  (lib/pure/retirement/retirement-bridge.ts). */
export const BRIDGE_SOURCE_LABELS: Record<
  "brokerage" | "roth" | "workplacePlan" | "traditionalIra" | "other",
  string
> = {
  brokerage: "Brokerage",
  roth: "Roth",
  workplacePlan: "Workplace plan (Rule of 55)",
  traditionalIra: "Traditional IRA",
  other: "Other",
};

/** A year's budget line when it spends a figure typed for an earlier year of its phase. */
export const carriedSpendingSourceLabel = (year: number) =>
  `Carried from ${year}`;

/** The Taxes in Retirement switch for Waterfall's Traditional cap at the Bracket Ceiling. */
export const ROTH_BRACKET_OVERLAY_LABEL = "Roth Bracket Overlay";
export const ROTH_BRACKET_OVERLAY_HELP =
  "ON: Waterfall stops drawing Traditional money at the Bracket Ceiling's bracket, and draws accounts in the default order, not your Withdrawal Order. OFF: Waterfall draws in your Withdrawal Order alone. It has no effect in Bracket Filling or Percentage routing.";

/** A saved snapshot pick that isn't an id: the run reads the latest. The Retirement page's
 *  note, and the Coast FIRE reading's. */
export const UNREADABLE_SNAPSHOT_NOTE =
  "The saved Portfolio Snapshot can't be read, so the latest snapshot is used.";

/** A retiree's Coast FIRE verdict: whether the plan passes, since nothing is left to stop.
 *  The tile, simulated note and sentence read these; the card's headline is shorter. */
export const RETIRED_PLAN_FAILS = "Already retired: the plan doesn't pass";
export const RETIRED_PLAN_HOLDS = "Already retired: the plan passes";

/** Baseline's retired answer, before the Simulation runs: the card, the dashboard and the
 *  sentence (which adds its caveat) read this one wording. */
export const RETIRED_BASELINE_HOLDS = `${FIXED_RETURN_PLAN}: already retired, and the plan passes`;

/** The Coast FIRE answers in a word: contributions could stop today, or at no age. */
export const COAST_FIRE_ALREADY = "Already there";
export const COAST_FIRE_NOT_REACHABLE = "Not reachable";

/** The fixed-return plan's Coast FIRE answer before the Simulation runs, marked as its own;
 *  `when` is the Coast FIRE reading's. */
export const coastFireBaselineOnly = (
  when: { label: string } | "today" | null,
  answer?: number | "already" | "retiredPlanHolds",
) =>
  answer === "retiredPlanHolds"
    ? RETIRED_BASELINE_HOLDS
    : `${FIXED_RETURN_PLAN}: ${when === "today" ? COAST_FIRE_ALREADY.toLowerCase() : (when?.label ?? "—")}`;
