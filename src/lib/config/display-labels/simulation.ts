// The Simulation panel's rows, apart from the display-labels index so the pages without the
// panel don't bundle them.
import type { DollarBasis } from "@/lib/config/enum-values";
import { formatPercent } from "@/lib/utils/percent";
import { glidePathMixName, pickHasNoMixOfItsOwn } from "./glide-path-names";
import {
  HISTORY_FIRST_YEAR,
  HISTORY_LAST_YEAR,
} from "@/lib/config/class-history";
import type { ReturnSource } from "@/lib/constants/return-source";
import type { SimulationPresetKey } from "@/lib/constants";
import {
  FIXED_RETURN_PLAN,
  THE_FIXED_RETURN_PLAN,
  glidePathName,
} from "./retirement-projection";
import { SIMULATION_BANDS } from "./simulation-runs";
import {
  ANCHOR_RATE_LABEL,
  ANCHOR_RATE_TIP,
  FIRST_YEAR_WITHDRAWAL_BASIS,
  FIRST_YEAR_WITHDRAWAL_LABEL,
} from "./withdrawal";

/** The pick grows at its own yearly rates (Money Guy's), not at its mix's returns. */
const growsAtOwnRates = pickHasNoMixOfItsOwn;

/** Why "Your rate" and the Simulation's return differ, said once in the Simulation panel. */
export const yourRateNote = (preset: SimulationPresetKey) =>
  growsAtOwnRates(preset)
    ? "Your rate is the growth rate table by age. A typical Simulation run grows at Money Guy's yearly rates, whatever that table holds."
    : "Your rate is the growth rate table by age. The Simulation draws each year's return from your investment mix, so its median can differ.";

/** The blended growth rate the Simulation card, its Assumptions row and sentence, and the chat's
 *  plan settings show: today's, at the current age, not a rate for the whole plan. */
export const GROWTH_RATE_TODAY = {
  label: "Growth rate today",
  means:
    "Today's growth rate, not a rate for the whole plan. It is the average yearly growth of the mix at your current age. The asset classes' returns are weighted by the glide path, and moved to your growth rate table's level when the Simulation is centred on it. Money Guy grows at Money Guy's rates, with Balanced's swings. It changes as the glide path shifts with age. A typical run compounds below it, because yearly swings cost growth.",
} as const;
/** The same label inside a sentence or under a figure. */
export const growthRateToday = () => GROWTH_RATE_TODAY.label.toLowerCase();

/** The band the anchor-rate and first-year withdrawal ranges span. */
const MIDDLE_HALF = SIMULATION_BANDS["p25-p75"].name;

/** The panel's inflation row. */
export const YOUR_INFLATION_ROW = {
  label: `Your Inflation (${FIXED_RETURN_PLAN}, and the Simulation's centre)`,
  tip: `Your yearly inflation rate: ${THE_FIXED_RETURN_PLAN} grows by it every year, and each Simulation trial varies around it. Typical: the Fed targets 2%; the US average has been about 3%.`,
} as const;

/** The panel's Outcome Distribution: its title names the page's dollar basis; the withdrawal
 *  range is always today's dollars, whatever the dollar switch says. */
export const OUTCOME_DISTRIBUTION = {
  title: (basis: DollarBasis) =>
    `Outcome Distribution (${basis === "real" ? "today's $" : "nominal $"})`,
  withdrawalRow: {
    label: `${FIRST_YEAR_WITHDRAWAL_LABEL} (${MIDDLE_HALF.toLowerCase()}, today's $)`,
    tip: `The first year that spends: ${FIRST_YEAR_WITHDRAWAL_BASIS}. Under strategies that start from your budget, every run starts from your budget.`,
  },
} as const;

/** The growth rate today row: the blended rate, and the rate a typical run compounds at (rates
 *  are fractions). */
export const blendedReturnRow = (run: {
  preset: SimulationPresetKey;
  blendedMedianRate: number;
  centred: boolean;
}) => ({
  label: GROWTH_RATE_TODAY.label,
  tip: `${GROWTH_RATE_TODAY.means} At today's mix a typical run compounds at about ${formatPercent(run.blendedMedianRate, 1)} a year, including your plan's inflation. Typical range of the average: 5-10% (bonds-heavy to equity-heavy).${centredText(run)}`,
});

const centredText = (run: { preset: SimulationPresetKey; centred: boolean }) =>
  !run.centred
    ? ""
    : ` Centred on ${
        growsAtOwnRates(run.preset)
          ? "Money Guy's yearly rates, so a typical run compounds at them."
          : "your growth rate table, so a typical run compounds at its rate, as the fixed-return plan does."
      } Every asset class moves by the same amount, which changes with age.`;

/** The note under both growth figures: a typical run's rate counts the plan's inflation. */
const INFLATION_INCLUDED = "inflation included";

/** The Simulation bar's growth figure: the rate a typical run compounds at today, its name and
 *  note, and the tip's two ends around the mix lines. The tip names the yearly average, the
 *  growth rate today (rates are fractions). */
export const BLENDED_RETURN_TILE = {
  name: "Growth today",
  note: INFLATION_INCLUDED,
  tipHead: (yearlyAverage: number) => [
    "What a typical run compounds at a year, including your plan's inflation, at today's mix. Yearly swings cost growth, so it is below the yearly average.",
    `${GROWTH_RATE_TODAY.label}, the yearly average: ${formatPercent(yearlyAverage, 2)}. Its typical range is 5-10%.`,
    `${GROWTH_RATE_TODAY.means} Today's mix:`,
  ],
  tipTail:
    "Same for every trial and every withdrawal strategy: strategies decide how much gets spent, not how the portfolio itself performs.",
} as const;

/** The growth figure for the whole plan: the typical run's yearly rates compounded from now to the
 *  plan's last year (a plan-wide year, with every person's age in the tip). */
export const LIFETIME_RETURN_TILE = {
  name: (lastYear: number | null) => `Growth to ${lastYear ?? "plan end"}`,
  note: INFLATION_INCLUDED,
  tip: (lastYear: string | null) => [
    `What a typical run compounds at a year from now to ${lastYear ?? "the plan's last year"}, including your plan's inflation.`,
    "It compounds each year's typical rate, and every year counts the same, whatever the balance. Today's growth rate beside it is this year's alone.",
  ],
} as const;

/** What the Simulation runs on: a glide path is only a mix, so no stored text describes it, and a
 *  pick with rates of its own says so. Which class figures apply is the "Your figures" badge's to
 *  say. */
export const glidePathDescription = (preset: SimulationPresetKey) =>
  growsAtOwnRates(preset)
    ? `${glidePathName(preset)}: a typical run grows at Money Guy's yearly rates, and the swings come from that mix.`
    : `${glidePathName(preset)}: a mix of asset classes by age.`;

/** The Profile settings band's Mix chip: the profile's glide path with its stock share today,
 *  its tip and the link to Custom's rows. */
export const MIX_CHIP_LABELS = {
  mix: "Mix",
  tip: "Your glide path: how your money is split among investments at each age. The Simulation draws each year's returns from it. Money Guy grows at Money Guy's rates, with Balanced's swings. The Fixed-return plan grows at your Growth rates.",
  editCustom: "Edit Custom glide path",
  builtInEditedInSettings: "Built-in mixes are edited in Settings",
} as const;

/** The asset class table's figure columns, after the class's name. */
export const CLASS_TABLE_HEADERS = [
  "Return above inflation",
  "With your plan's inflation",
  "Vol",
  "Alloc",
] as const;

/** The profile's Returns pick, beside its Mix: where the Simulation takes each class's growth. */
export const RETURNS_PICK_LABELS = {
  returns: "Returns",
  tip: "Where the Simulation gets each asset class's growth and swings, above inflation. Vanguard expects less from US stocks and more from international stocks, bonds and cash. The Fixed-return plan doesn't use this.",
  sources: {
    history: `Market history (${HISTORY_FIRST_YEAR}–${HISTORY_LAST_YEAR})`,
    forecast: "Vanguard's forecast",
  } satisfies Record<ReturnSource, string>,
  unusedBecause: {
    ownRates: "Not used: Money Guy grows at its own rates.",
    centred:
      "Not used: the Simulation is centred on your Growth rates (Settings → Growth and glide paths).",
  },
  /** What the Simulation bar names instead while the run doesn't take the pick. */
  centredOn: {
    ownRates: "Centred on Money Guy's yearly rates",
    centred: "Centred on your growth rates",
  },
} as const;

/** The Simulation bar: the mix's name, the trial count and each figure's name and note. */
export const SIMULATION_BAR_LABELS = {
  mix: glidePathMixName,
  trials: (count: number) =>
    `${count.toLocaleString()} ${count === 1 ? "trial" : "trials"}`,
  swings: {
    name: "Swings",
    note: "typical 8–19%",
    tipHead:
      "Blended annual volatility (standard deviation of returns) across your current glide-path allocation:",
    tipTail:
      "Higher volatility means a wider range of possible outcomes per trial — this is what actually creates the spread between a “bad luck” and “good luck” simulated future, same for every withdrawal strategy.",
  },
  inflation: { name: "Inflation", note: "typical 2–3%" },
  balanceNote: "of your balance",
  zone: { title: "Simulation", why: "what was run" },
  trialsTip:
    "Number of independent simulated lifetimes run, each with its own randomized sequence of yearly returns and inflation. Your strategy's success rate is simply the share of these trials that never run out of money — more trials means a more stable estimate of that share, at the cost of slower simulation.",
  taxAwareTip:
    "Advanced tax mode: every trial taxes each account by its own rules (Traditional, Roth, HSA, brokerage) as it draws. Simple mode, the other choice, holds retirement money as one untaxed pot. It leaves out Portfolio savings and the Brokerage page's annual increase.",
  yourFiguresTip:
    "One or more asset classes are using changed return/volatility figures instead of their stored ones — the return, volatility, and asset-mix figures below already reflect your numbers.",
} as const;

/** The panel's row under Guardrails: the range the runs anchored on (rates are fractions). */
export const anchorRateRow = (range: { p25: number; p75: number }) => ({
  label: ANCHOR_RATE_LABEL,
  value: `${formatPercent(range.p25, 1)} – ${formatPercent(range.p75, 1)}`,
  tip: `${ANCHOR_RATE_TIP} The range is the ${MIDDLE_HALF.toLowerCase()}: runs differ because their balances differ.`,
});
