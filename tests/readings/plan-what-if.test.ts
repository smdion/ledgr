/**
 * The what_if envelope carries the what-if reading's lead (fixed returns, both sides) while the
 * saved plan's Simulation has run, names the what-if's missing Simulation, frames itself as a
 * what-if, and sends a refusal in the page's words.
 */
/* eslint-disable no-restricted-syntax -- as unknown as builds a nest egg reading with only the points the what-if reads */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  WHAT_IF_KEEPS_CHANGES_BY_YEAR,
  WHAT_IF_NO_SIMULATION,
  WHAT_IF_NOT_YOUR_PLAN,
  WHAT_IF_REFUSALS,
  WHAT_IF_SIZED_FROM_BALANCE,
  WHAT_IF_TYPED_SPENDING,
} from "@/lib/config/display-labels/what-if";
import type { NestEggReading } from "@/lib/pure/retirement/nest-egg-reading";
import { whatIfReadingOf } from "@/lib/pure/retirement/what-if";
import type { Envelope } from "@/server/readings/envelope";
import { whatIfTool } from "@/server/tools/what-if";
import { planVerdictReadingFor } from "../fixtures/plan-verdict-reading";
import { envelopeBreaks, served, shapedBy } from "./contract";

const ran = {
  status: "ran",
  ranAt: "2026-12-13T11:48:00.000Z",
  preset: "default",
} as const;
const shown = (envelope: Envelope) =>
  Object.fromEntries(envelope.figures.map((f) => [f.key, f.display]));

const point = (year: number, today: number) => ({
  age: 65,
  year,
  when: { year, ages: [], label: String(year) },
  baseline: { today, nominal: today * 1.5 },
  simulated: null,
});
const nestEgg = (atRetirement: number, atEnd: number) =>
  ({
    atRetirement: point(2031, atRetirement),
    atEnd: point(2055, atEnd),
    notes: [],
  }) as unknown as NestEggReading;

const sooner = { lever: "retireYears", years: -2 } as const;
const spendMore = { lever: "retirementSpending", monthly: 1000 } as const;
const noMiss = { sizedFromBalance: false, typedSpending: false };
const reading = (
  whatIf: typeof sooner | typeof spendMore = sooner,
  spendingReach = noMiss,
) =>
  whatIfReadingOf({
    whatIf,
    saved: {
      verdict: planVerdictReadingFor(undefined, 0.93),
      nestEgg: nestEgg(900_000, 400_000),
    },
    scenario: {
      verdict: planVerdictReadingFor(80, undefined),
      nestEgg: nestEgg(750_000, 0),
    },
    spendingReach,
  });

describe("what_if meets the reading contract", () => {
  it("leads with both sides at fixed returns, the saved plan's Simulation beside them", async () => {
    const r = reading();
    const envelope = (await shapedBy(
      whatIfTool,
      served({ ...r, refused: null }, ran),
      { whatIf: sooner },
    )) as Envelope;
    expect(envelopeBreaks(r, envelope)).toEqual([]);
    expect(envelope.answers.map((a) => [a.basis, a.leads])).toEqual([
      ["fixedReturns", true],
      ["simulation", false],
    ]);
    expect(shown(envelope)).toMatchObject({
      "whatIf.change": "Retire 2 years sooner",
      "whatIf.savedHolds": "Yes",
      "whatIf.savedNestEgg": "$900,000.00",
      "whatIf.whatIfHolds": "No",
      "whatIf.whatIfFailureYear": "2046",
      "whatIf.whatIfNestEgg": "$750,000.00",
      "whatIf.whatIfEndBalance": "$0.00",
      "whatIf.savedSuccessRate": "93%",
    });
    expect(envelope.missing).toEqual([
      expect.objectContaining({
        key: "whatIfSimulation",
        says: WHAT_IF_NO_SIMULATION,
      }),
    ]);
    expect(envelope.leavesOut).toEqual([
      WHAT_IF_NOT_YOUR_PLAN,
      WHAT_IF_KEEPS_CHANGES_BY_YEAR,
    ]);
  });

  it("says which years a spending change can't reach: typed and balance-sized ones", async () => {
    const r = reading(spendMore, {
      sizedFromBalance: true,
      typedSpending: true,
    });
    const envelope = (await shapedBy(
      whatIfTool,
      served({ ...r, refused: null }, ran),
      { whatIf: spendMore },
    )) as Envelope;
    expect(shown(envelope)["whatIf.change"]).toBe(
      "Spend $1,000 a month more in retirement",
    );
    expect(envelope.leavesOut).toEqual([
      WHAT_IF_NOT_YOUR_PLAN,
      WHAT_IF_SIZED_FROM_BALANCE,
      WHAT_IF_TYPED_SPENDING,
    ]);
  });

  it("names the what-if's figures as the what-if's, shown only in the chat", async () => {
    const envelope = (await shapedBy(
      whatIfTool,
      served({ ...reading(), refused: null }, ran),
      { whatIf: sooner },
    )) as Envelope;
    const whatIfFigure = envelope.figures.find(
      (f) => f.key === "whatIf.whatIfNestEgg",
    );
    const savedFigure = envelope.figures.find(
      (f) => f.key === "whatIf.savedNestEgg",
    );
    expect(whatIfFigure?.scope).toBe("The what-if");
    expect(whatIfFigure?.shownOn.page).toBe("Chat");
    expect(savedFigure?.shownOn).toEqual({
      page: "Retirement",
      card: "Nest Egg at Retirement",
    });
  });

  it("sends a refusal in the page's words, with no figure but the change", async () => {
    const envelope = (await shapedBy(
      whatIfTool,
      served({ whatIf: sooner, refused: "alreadyRetired" as const }),
      { whatIf: sooner },
    )) as Envelope;
    expect(envelope.missing).toEqual([
      expect.objectContaining({ says: WHAT_IF_REFUSALS.alreadyRetired }),
    ]);
    expect(envelope.figures.map((f) => f.key)).toEqual(["whatIf.change"]);
  });

  it("refuses a second lever or one outside the list before any query", async () => {
    expect(
      whatIfTool.input.safeParse({
        whatIf: { lever: "returnRate", rate: 0.05 },
      }).success,
    ).toBe(false);
  });
});
