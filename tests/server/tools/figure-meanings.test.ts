/**
 * The check the chat tools' tests run on each answer (figure-meanings.ts):
 * a number or yes/no with no meaning fails, as does a meaning naming a
 * glossary term or CALCULATIONS row the docs don't have.
 */
import { describe, it, expect } from "vitest";
import { numberTokens } from "@/server/chat/cite-scan";
import { PLAN_YEAR_MEANINGS } from "@/server/readings/meanings/plan-year";
import { SIMULATION_MEANINGS } from "@/server/readings/meanings/simulation";
import { READINGS } from "@/server/readings/registry";
import type { Meaning } from "@/server/tools/figures";
import { unexplainedFigures } from "./figure-meanings";

const meaning = { label: "Net worth", means: "Owned less owed." };

/** The two shapes the check reads besides an envelope's figures: a value with its meaning, and
 *  rows with one legend for their columns. */
const figure = <V>(value: V, how: Meaning) => ({ value, ...how });
const table = <R extends object>(
  legend: Partial<Record<keyof R & string, Meaning>>,
  rows: R[],
) => ({ legend, rows });

describe("unexplainedFigures", () => {
  it("fails a bare number or yes/no, wherever it sits", () => {
    expect(
      unexplainedFigures({ ready: true, a: 1, b: { c: [false] } }),
    ).toEqual(["$.a", "$.b.c[0]"]);
  });

  it("passes a figure, and a table's columns its legend explains", () => {
    expect(
      unexplainedFigures({
        total: figure(5, meaning),
        years: table({ netWorth: meaning }, [{ name: "x", netWorth: 3 }]),
      }),
    ).toEqual([]);
  });

  it("fails a table column the legend leaves out", () => {
    expect(
      unexplainedFigures(
        table({ netWorth: meaning }, [{ netWorth: 3, cash: 1 }]),
      ),
    ).toEqual(["$.rows[0].cash"]);
  });

  it("fails a glossary term or row the docs don't have", () => {
    expect(
      unexplainedFigures({
        a: figure(1, {
          ...meaning,
          glossary: "Coast FIRE",
          calculation: "ENG-26",
        }),
        b: figure(1, {
          ...meaning,
          glossary: "No such term",
          calculation: "XX-1",
        }),
      }),
    ).toEqual([
      '$.b: glossary term "No such term" is not in GLOSSARY.md',
      '$.b: row "XX-1" is not in CALCULATIONS.md',
    ]);
  });
});

describe("the readings' labels", () => {
  const meanings: Meaning[] = [
    ...READINGS.flatMap((r) => Object.values(r.figures)).map(
      (spec) => spec.meaning,
    ),
    ...Object.values(PLAN_YEAR_MEANINGS),
    ...Object.values(SIMULATION_MEANINGS),
  ];
  // A label's digits are fine only in a name the answer check masks (59½, a band's name).
  it("hold no number the answer check would read, so the model can repeat a label", () => {
    const labels = meanings.map((m) => m.label);
    expect(labels.filter((l) => numberTokens(l).length > 0)).toEqual([]);
  });

  it("and no label or meaning writes a number the answer check would refuse", () => {
    const written = meanings.flatMap(({ label, means }) =>
      [label, means].flatMap((text) =>
        numberTokens(text).map((n) => `${n.text}: ${text}`),
      ),
    );
    // Known: the rebalancing band's three sizes, until the asset mix sends them as figures.
    const band =
      /^\d+%?: Yes when the row is off target by more than \d+ points/;
    const known = [...new Set(written)].filter((w) => band.test(w));
    expect(known).toHaveLength(3);
    expect([...new Set(written)].filter((w) => !band.test(w))).toEqual([]);
  });
});

describe("the readings' meanings", () => {
  // A share compares in today's dollars: a rate, with no dollars of its own.
  const SHARE = new Set(["budgetBuyingPower"]);
  const UNIT =
    /today's dollars|year's (?:own )?dollars|dollars of (?:its year|that day)/i;
  it("leave an amount's dollars to its display, which writes them", () => {
    const restated = READINGS.flatMap((r) => Object.entries(r.figures))
      .filter(([name]) => !SHARE.has(name))
      .filter(([, spec]) =>
        // Each Simulation trial's own deflator is more than the unit.
        UNIT.test(spec.meaning.means.replaceAll("its trial's today's", "")),
      )
      .map(([name]) => name);
    expect(restated).toEqual([]);
  });

  it("send an age as written by its year's cite, so it is cited alone only without its year", () => {
    expect(PLAN_YEAR_MEANINGS.age.means).toContain(
      "That year's cite writes this age unless the answer cites it before its year or later in the same sentence. In a later sentence, leave it out: the year's cite already wrote it.",
    );
  });
});
