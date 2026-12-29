/** The withdrawal reading: year 1's withdrawal at fixed returns, and the Simulation's median of
 *  it. Two figures, not two answers to one question. */
import { z } from "zod/v4";
import { REPORT_PAGE } from "@/lib/config/page-contents";
import { WITHDRAWAL_ABSENT } from "@/lib/config/display-labels/withdrawal";
import type { Missing, RunState } from "@/lib/pure/readings/reading-state";
import type { WithdrawalReading } from "@/lib/pure/retirement/withdrawal-reading";
import { WITHDRAWAL_MEANINGS as W } from "@/server/readings/meanings/withdrawal";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";
import {
  RETIREMENT_PROFILE_CARD,
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";

const SHOWN_ON = { page: "Dashboard", card: "Retirement" };
/** The Retirement page card whose Run button runs the Simulation. */
const RUN_CARD = "Investment Survival";

const today = { today: true } as const;
const period = "in the first retirement year";
const SPECS = {
  firstSpendingYear: { meaning: W.firstSpendingYear, basis: "fixedReturns" },
  yearOne: {
    meaning: W.yearOne,
    basis: "fixedReturns",
    dollars: today,
    period,
  },
  yearOneNominal: {
    meaning: W.yearOneNominal,
    basis: "fixedReturns",
    period,
  },
  simulatedMedian: {
    meaning: W.simulatedMedian,
    basis: "simulation",
    dollars: today,
    period,
    shownOn: { page: REPORT_PAGE, card: "Executive Summary" },
  },
} as const;

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = WithdrawalReading & { run: RunState; readAt: string };

/** A plan with no year that spends has neither figure. */
const noSpendingYear: Missing<LedgrText> = {
  key: "sustainableWithdrawal",
  label: ledgr(W.yearOne.label),
  status: "unavailable",
  says: ledgr(WITHDRAWAL_ABSENT.noSpendingYear),
  enterOn: RETIREMENT_PROFILE_CARD,
};

/** Year 1 at fixed returns leads, as the Dashboard row shows it; the Simulation's median follows,
 *  shown only in the printed report. */
function withdrawalParts(r: Reading, f: F): EnvelopeParts {
  const { yearOne, simulated } = r;
  const answers: Answer[] = [];
  if (!("absent" in yearOne))
    answers.push({
      basis: "fixedReturns",
      leads: true,
      figures: [
        f.year("firstSpendingYear", yearOne),
        f.money("yearOne", yearOne.today),
        f.moneyIn("yearOneNominal", yearOne.nominal, yearOne.year),
      ],
    });
  if (simulated && !("absent" in simulated))
    answers.push({
      basis: "simulation",
      leads: false,
      figures: [f.money("simulatedMedian", simulated.today)],
    });
  const missing =
    "absent" in yearOne
      ? [
          yearOne.absent === "noSpendingYear"
            ? noSpendingYear
            : projectionMissing(yearOne.why),
        ]
      : simulated && "absent" in simulated
        ? [simulationMissing(simulated, RUN_CARD)]
        : [];
  return { asOf: r.asOf, answers, missing, notes: r.notes };
}

export const withdrawal = defineReading({
  key: "withdrawal",
  procedure: "projection.readings.getWithdrawal",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "retirement_withdrawal",
    answers:
      "Call this for any question about the first-year withdrawal (once called the sustainable withdrawal), or how much the household can withdraw in retirement, for today's saved plan. It gives two different figures: year 1's withdrawal at fixed returns, and the median of that figure over the last Simulation run (never started here). Name each by its label and never merge them.",
    notFor:
      "Call neither a safe or tested amount: retirement_verdict says whether the plan holds.",
    input: z.strictObject({}),
    // No input: the server builds the saved plan's.
    args: () => undefined,
  },
  read: (r) => ({ now: new Date(r.readAt), run: r.run }),
  envelope: withdrawalParts,
});
