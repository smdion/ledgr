/** The Checkup's emergency fund row in words: the page's numbers, and any surface's own. */
import { describe, expect, it } from "vitest";
import {
  EFUND_TEXT,
  efundShortfall,
  efundWords,
} from "@/lib/pure/savings/efund-words";

describe("efundWords", () => {
  it("states the months, and no next step once the target is met", () => {
    expect(efundWords(3.04, 2000, EFUND_TEXT)).toEqual({
      headline: "Emergency fund covers 3.0 months of essential expenses",
      nextStep: null,
    });
  });

  it("states what to add below the target, with the essentials a month", () => {
    const { nextStep } = efundWords(1, 2000, EFUND_TEXT);
    expect(efundShortfall(1, 2000)).toBe(4000);
    expect(nextStep).toBe(
      "Add about $4,000.00 to your emergency fund to reach 3 months of essential expenses ($2,000.00 a month)",
    );
  });

  it("without essentials, asks to build the fund", () => {
    expect(efundWords(1, null, EFUND_TEXT).nextStep).toBe(
      "Build your emergency fund to 3 months of essential expenses",
    );
  });

  it("writes each number through the surface's own words, in the order said", () => {
    const said: string[] = [];
    const note = (name: string) => (n: number) => {
      said.push(`${name}=${n}`);
      return `{${name}}`;
    };
    const { headline, nextStep } = efundWords(1, 2000, {
      months: note("months"),
      target: note("target"),
      shortfall: note("shortfall"),
      essentials: note("essentials"),
    });
    expect(headline).toBe(
      "Emergency fund covers {months} months of essential expenses",
    );
    expect(nextStep).toContain("{shortfall}");
    expect(said).toEqual([
      "months=1",
      "target=3",
      "shortfall=4000",
      "essentials=2000",
    ]);
  });
});
