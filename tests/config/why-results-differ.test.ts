/** The line on why the Fixed-return plan and the Simulation differ: its words for each source of
 *  each rate, and the half-point gap it needs. */
import { describe, expect, it } from "vitest";
import { whyResultsDiffer } from "@/lib/config/display-labels/why-results-differ";

type Args = Parameters<typeof whyResultsDiffer>[0];
const FORECASTS = { published: true, own: false };
const line = (over: Partial<Args> = {}) =>
  whyResultsDiffer({
    fixed: { rate: 0.081, source: "table" },
    simulated: { rate: 0.0662, growth: "mix" },
    classes: FORECASTS,
    ...over,
  });

describe("why the two results differ", () => {
  it("typed growth rates against market history", () => {
    expect(line()).toBe(
      "The Fixed-return plan grows at your growth rates, about 8.1% a year. A typical Simulation run grows at about 6.6%, from market history. Both include inflation.",
    );
  });

  it("no typed growth rates: the plan grows at Money Guy's", () => {
    expect(line({ fixed: { rate: 0.08, source: "rule" } })).toBe(
      "The Fixed-return plan grows at yearly rates based on Money Guy's, about 8.0% a year. A typical Simulation run grows at about 6.6%, from market history. Both include inflation.",
    );
  });

  it("asset class figures of the household's own, all or some", () => {
    expect(line({ classes: { published: false, own: true } })).toMatch(
      /about 6\.6%, from your own asset class figures\. Both include inflation\.$/,
    );
    expect(line({ classes: { published: true, own: true } })).toMatch(
      /about 6\.6%, from market history and your own asset class figures\. Both include inflation\.$/,
    );
  });

  it("the Money Guy mix against typed growth rates", () => {
    expect(line({ simulated: { rate: 0.07, growth: "rule" } })).toBe(
      "The Fixed-return plan grows at your growth rates, about 8.1% a year. A typical Simulation run grows at about 7.0%, on yearly rates based on Money Guy's. Both include inflation.",
    );
  });

  it("a Simulation centred on the growth rates reads the plan's own rate: no line", () => {
    expect(line({ simulated: { rate: 0.081, growth: "table" } })).toBeNull();
  });

  it("shows from half a point, as the two rates read on screen, either way round", () => {
    const at = (rate: number) =>
      line({ simulated: { rate, growth: "mix" } }) !== null;
    expect(at(0.0764)).toBe(true);
    expect(at(0.0766)).toBe(false);
    expect(at(0.081)).toBe(false);
    expect(at(0.0856)).toBe(true);
  });
});
