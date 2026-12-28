import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ToMaxNote } from "@/components/contributions/cap-note";

function text(
  fundingPct: number,
  pctOfSalaryToMax: number | null,
  fundingMissing: number,
  blended = false,
) {
  const metrics = {
    employeeContrib: 0,
    employerMatch: 0,
    totalContrib: 0,
    fundingPct,
    fundingMissing,
    pctOfSalaryToMax,
  };
  return render(<ToMaxNote metrics={metrics} blended={blended} />).container
    .textContent;
}

describe("ToMaxNote", () => {
  it("names the whole percent of pay still needed", () => {
    expect(text(0.8, 3.6, 4_000)).toBe("Need +3% to max");
  });

  it("says the plan reaches the limit, Nearly while some is left", () => {
    expect(text(0.99, 0.4, 100)).toBe("Nearly set to max");
    expect(text(1, 0, 0)).toBe("Set to max");
    expect(text(0.99, 0.4, 100, true)).toBe("Nearly on track to max");
    expect(text(1, 0, 0, true)).toBe("On track to max");
  });

  it("says nothing over the limit or with no percent of pay", () => {
    expect(text(1.2, 0, 0)).toBe("");
    expect(text(0.5, null, 500)).toBe("");
  });
});
