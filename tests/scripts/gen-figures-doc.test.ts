/** docs/FIGURES.md is built from the readings registry and fails a figure without its
 *  CALCULATIONS.md row. */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { calculationIds, figuresDoc } from "../../scripts/gen-figures-doc";
import { READINGS } from "@/server/readings/registry";

const calculations = readFileSync("docs/CALCULATIONS.md", "utf8");
const lists = {
  otherQueries: [],
  gaps: [{ topic: "taxes", page: "Taxes this year", headline: "Tax figures" }],
};

describe("figuresDoc", () => {
  it("writes one row per registry figure, then a reading a hand-written tool reads, then the gaps", () => {
    const { text, problems } = figuresDoc({
      calculations,
      handWritten: ["projection.readings.getYear", null],
      lists,
    });
    expect(problems).toEqual([]);
    for (const { key, shownOn, figures } of READINGS)
      for (const [name, spec] of Object.entries(figures)) {
        const where = spec.shownOn ?? shownOn;
        const start = `| ${where.page} | ${where.card} |`;
        const rows = text
          .split("\n")
          .map((line) => line.replace(/ +\|/g, " |"))
          .filter((line) => line.includes(`| ${key}.${name} |`));
        expect(rows, `${key}.${name}`).toHaveLength(1);
        expect(rows[0]?.startsWith(start), `${key}.${name}`).toBe(true);
      }
    expect(text).toMatch(/^\| year +\| `projection\.readings\.getYear` \|$/m);
    expect(text).toMatch(
      /^\| Taxes this year \| +\| Tax figures \| taxes \|$/m,
    );
    expect(text.match(/^\| -+ \| -+ \|$/gm)).toHaveLength(1);
  });

  it("fails a figure whose CALCULATIONS.md row doesn't exist", () => {
    const { problems } = figuresDoc({
      calculations: "| ENG-31 | Coast FIRE |",
      handWritten: [],
      lists,
    });
    expect(problems).toContain(
      "planVerdict.holds: its CALCULATIONS.md row (SIM-10) doesn't exist",
    );
  });
});

describe("calculationIds", () => {
  it("reads each row's id", () => {
    expect(calculationIds("| ENG-31 | a |\n| SIM-9 | b |\ntext ENG-1")).toEqual(
      new Set(["ENG-31", "SIM-9"]),
    );
  });
});
