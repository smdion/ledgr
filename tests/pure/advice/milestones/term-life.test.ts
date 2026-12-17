/** Whether the protection checklist asks about term life (termLifeNotNeeded). Invented answers. */
import { describe, it, expect } from "vitest";
import { termLifeNotNeeded } from "@/lib/pure/advice/milestones/term-life";

describe("termLifeNotNeeded", () => {
  it("asks unless the household is self-insured or ticks that no one depends on its income", () => {
    const ask = (fiProgress: number, noDependants?: boolean) =>
      termLifeNotNeeded({ checklist: { noDependants } }, { fiProgress });
    expect(ask(0.5)).toBeNull();
    expect(ask(0.5, false)).toBeNull();
    expect(ask(0.5, true)).toBe("no one depends on your income");
    expect(ask(1)).toBe(
      "investments have reached the FI target, so the household is self-insured",
    );
    expect(ask(1.2, true)).toBe(
      "investments have reached the FI target, so the household is self-insured",
    );
  });
});
