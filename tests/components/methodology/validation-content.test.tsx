/**
 * Methodology → Validation shows the benchmark cases the tests run: one row
 * per success-rate case, with the bounds its test accepts, and the
 * market-history figures outside their published ranges.
 */
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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

  it("shows each benchmark's result beside the bounds its test accepts", () => {
    render(<ValidationContent />);
    const row = (scenario: string) =>
      screen.getByText(scenario).closest("tr")!.textContent;
    expect(row("4% SWR, 50/50, 30yr")).toBe(
      "4% SWR, 50/50, 30yr~95%97.1%> 82%, ≤ 100%5,000",
    );
    expect(
      screen.getByText(/each of these tests draws 10,000 sequences/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Validated Against Financial Math/ }),
    );
    expect(row("Compound growth")).toContain("$196,715$194,509>");
    fireEvent.click(screen.getByRole("button", { name: /Sensitivity Curves/ }));
    expect(
      screen.getByText(/20yr: 99\.4% \(test accepts > 95%\)/),
    ).toBeInTheDocument();
  });

  it("names the market-history figures outside their published ranges", () => {
    render(<ValidationContent />);
    fireEvent.click(
      screen.getByRole("button", { name: /Institutional Asset Assumptions/ }),
    );
    expect(
      screen.getByText(
        "Ledgr's market-history swing for US Bonds (8.8%), TIPS (8.2%) and Cash (2.5%) is above the published range.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryAllByText(/^Ledgr's market-history/)).toHaveLength(1);
  });
});
