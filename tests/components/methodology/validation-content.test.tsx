/**
 * Methodology → Validation shows the benchmark cases the tests run: one row
 * per success-rate case, with the bounds its test accepts.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ValidationContent } from "@/components/methodology/validation-content";
import { successRateCases } from "@/lib/config/validation-benchmarks";

describe("ValidationContent", () => {
  it("lists each published-research case with the bounds its test accepts", () => {
    render(<ValidationContent />);
    const cases = (
      ["trinity", "cfiresim", "sweep", "shipped"] as const
    ).flatMap((suite) => successRateCases(suite));
    const rows = screen.getAllByRole("row");
    for (const c of cases) {
      const published = c.published;
      if (published === null) continue;
      expect(rows.some((row) => row.textContent?.includes(published))).toBe(
        true,
      );
    }
    expect(
      screen.getByText("3% SWR, default glide path, 30yr"),
    ).toBeInTheDocument();
    expect(screen.getByText("4% SWR, 50/50, 30yr")).toBeInTheDocument();
    expect(screen.getByText("> 82%, ≤ 100%")).toBeInTheDocument();
    expect(
      screen.getByText("3.25% SWR, 75/25, 40yr, $2,770,000 from age 55"),
    ).toBeInTheDocument();
  });
});
