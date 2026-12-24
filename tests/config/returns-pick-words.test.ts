/** The Returns tip and the Methodology say Vanguard expects less than history from US stocks and
 *  more from international stocks, bonds and cash. These hold the words to the shipped figures. */
import { describe, it, expect } from "vitest";
import { returnSourceRows } from "@/lib/pure/simulation/return-source";

const rows = Object.fromEntries(
  returnSourceRows().map((r) => [
    r.name,
    r.forecastAbove - r.history.compounded,
  ]),
);

describe("Vanguard's forecast against market history", () => {
  it("is lower for US stocks", () => {
    expect(rows["US Equities"]).toBeLessThan(0);
  });

  it.each([
    "International Equities",
    "US Bonds",
    "International Bonds",
    "Cash",
  ])("is higher for %s", (name) => {
    expect(rows[name]).toBeGreaterThan(0);
  });
});
