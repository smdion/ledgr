/** The savings rate reading: this tax year's projected full year at the saved switches, with
 *  and without the employer match, the one the switches show first leading. */
import { z } from "zod/v4";
import { SAVINGS_RATE_SENTENCES } from "@/lib/config/display-labels/savings-rate-sentences";
import type { HouseholdSavings } from "@/lib/pure/contributions/savings-rate";
import type { savingsRateReadingOf } from "@/lib/pure/contributions/savings-rate-reading";
import { planYear } from "@/lib/utils/plan-year";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr } from "@/server/readings/ledgr-text";
import {
  SAVINGS_RATE_MEANINGS as M,
  SAVINGS_RATE_SIDES,
} from "@/server/readings/meanings/savings-rate";
import type { Meaning } from "@/server/tools/figures";

const SHOWN_ON = { page: "Contributions", card: "Total Savings" };

const today = { today: true } as const;
const setting = (meaning: Meaning, money = false): FigureSpec => ({
  meaning,
  basis: "setting",
  dollars: money ? today : null,
});
const side = (s: (typeof SAVINGS_RATE_SIDES)["withMatch"], key: string) => ({
  [`${key}Rate`]: setting(s.rate),
  // The builder's `during` gives the tax year.
  [`${key}Saved`]: setting(s.saved, true),
  [`${key}RetirementShare`]: setting(s.retirementShare),
  [`${key}PortfolioShare`]: setting(s.portfolioShare),
});

const SPECS = {
  taxYear: setting(M.taxYear),
  pay: setting(M.pay, true),
  matchCounted: setting(M.matchLeads),
  portfolioCounted: setting(M.portfolio),
  highIncomeLine: {
    ...setting(M.highIncomeLine, true),
    period: { every: "year" as const },
  },
  payAtOrAboveLine: setting(M.atOrAboveLine),
  checkupLight: setting(M.checkupLight),
  greenBar: setting(M.greenBar),
  yellowBar: setting(M.yellowBar),
  ...side(SAVINGS_RATE_SIDES.withMatch, "withMatch"),
  ...side(SAVINGS_RATE_SIDES.withoutMatch, "withoutMatch"),
};

type F = FigureBuilder<string>;
type Reading = ReturnType<typeof savingsRateReadingOf> & { year: number };
type Side = "withMatch" | "withoutMatch";

/** The Checkup light's word. */
const LIGHT = { green: "Green", yellow: "Yellow", red: "Red" } as const;

/** One side's figures: the rate, the dollars it counts and each group's share of pay. */
function sideFigures(
  f: F,
  key: Side,
  { all, counted }: { all: HouseholdSavings; counted: HouseholdSavings },
): FigureId[] {
  // A group with no money isn't listed.
  const share = (group: "retirement" | "portfolio") =>
    all.groups
      .filter((g) => g.group === group)
      .reduce((s, g) => s + g.share, 0);
  return [
    f.savingsRate(`${key}Rate`, counted.rate),
    f.money(`${key}Saved`, counted.total),
    f.savingsRate(`${key}RetirementShare`, share("retirement")),
    f.savingsRate(`${key}PortfolioShare`, share("portfolio")),
  ];
}

/** The savings rate reading's envelope parts. */
function savingsRateParts(r: Reading, f: F): EnvelopeParts {
  const pageSays = { template: ledgr(r.sentence), figures: [] };
  const notes = r.notes;
  if (r.leads === "none")
    return {
      asOf: null,
      pageSays,
      answers: [],
      // Pay that is still to come is entered already: pageSays alone says why there is no rate.
      missing:
        r.verdict.kind === "noPayYet"
          ? []
          : [
              {
                key: "pay",
                label: ledgr(M.pay.label),
                status: "notEntered",
                says: ledgr(SAVINGS_RATE_SENTENCES.noPay),
                enterOn: {
                  page: ledgr("Paycheck"),
                  card: ledgr("Pay stub (one check)"),
                },
              },
            ],
      notes,
    };
  const { switches, verdict } = r;
  const forYear = `for ${r.year}`;
  const shared = [
    f.year("taxYear", planYear(r.year, [])),
    f.money("pay", r.withMatch.counted.compensation, { period: forYear }),
    f.yesNo("matchCounted", !switches.excludeMatch),
    f.yesNo("portfolioCounted", switches.includePortfolio),
    f.money("highIncomeLine", switches.highIncomeLine),
    f.yesNo("payAtOrAboveLine", switches.highIncome),
    f.text("checkupLight", ledgr(LIGHT[verdict.level])),
    f.rate("greenBar", verdict.bars[0]),
    f.rate("yellowBar", verdict.bars[1]),
  ];
  const answerOf = (key: Side): Answer => ({
    basis: "setting",
    leads: r.leads === key,
    figures: [
      ...f.during(forYear, () => sideFigures(f, key, r[key])),
      ...shared,
    ],
  });
  const answers = [answerOf("withMatch"), answerOf("withoutMatch")];
  answers.sort((a, b) => Number(b.leads) - Number(a.leads));
  return { asOf: null, pageSays, answers, notes };
}

export const savingsRate = defineReading({
  key: "savingsRate",
  procedure: "projection.readings.getSavingsRate",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "savings_rate",
    answers:
      "Call this for the savings rate: the share of gross pay the household puts into its contribution accounts, for this tax year's projected full year, counted by the household's saved switches as the Contributions page counts it. Both answers are sent, with and without the employer match; the leading one is what the saved switches show first (someone's own browser switch can differ), so say which one you give.",
    notFor:
      "It isn't the Expenses page's \"Savings Rate\" (take-home pay less spending), and it doesn't give each person's or account's contributions: paycheck does.",
    input: z.strictObject({}),
    // No input: the server reads the saved switches and the projected year.
    args: () => undefined,
  },
  // No Simulation run: nothing counts from the request's instant.
  read: () => ({}),
  envelope: savingsRateParts,
});
