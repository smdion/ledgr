/** Compare Years: the pickers, the "so far" and missing states, and the print button. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { CompareContent } from "@/app/(dashboard)/historical/compare/compare-content";
import { YEAR_COMPARE_WORDS } from "@/lib/config/display-labels/year-compare";
import {
  compareMoney,
  yearsToCompare,
  type CompareYear,
} from "@/lib/pure/net-worth/year-compare";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const WORTH: Record<number, number> = {
  2024: 100_000,
  2025: 150_000,
  2026: 180_000,
};
const YEARS: CompareYear[] = [
  { year: 2026, state: "soFar" },
  { year: 2025, state: "closed" },
  { year: 2024, state: "closed" },
];

/** The reading over `recorded`, answered for whatever years the page asks. */
function serve(recorded: CompareYear[]) {
  setQuery(
    "projection.readings.getYearCompare",
    (picked?: { yearA: number; yearB: number }) => {
      const pair = yearsToCompare(recorded, picked);
      const worth = ({ year, state }: CompareYear) =>
        state === "noRecord" ? null : WORTH[year]!;
      return {
        recorded,
        pair,
        sections: pair && {
          netWorth: {
            title: "Net Worth",
            rows: [
              compareMoney("netWorth", "Net worth", {
                earlier: worth(pair.earlier),
                later: worth(pair.later),
              }),
            ],
            notes: [],
            about: ["A line under the table."],
          },
        },
        today: "2026-06-15",
      };
    },
  );
}

const cells = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .map((row) =>
      [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
    );

beforeEach(resetTrpcMock);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Compare Years", () => {
  it("opens on the two latest closed years", () => {
    serve(YEARS);
    render(<CompareContent />);
    expect(cells()).toEqual([
      ["Figure", "2024", "2025", "Change", "Change %"],
      ["Net worth", "$100,000.00", "$150,000.00", "+$50,000.00", "+50.0%"],
    ]);
    expect(screen.getByText("A line under the table.")).toBeTruthy();
  });

  it("compares the year in progress, labelled so far", () => {
    serve(YEARS);
    render(<CompareContent />);
    fireEvent.change(screen.getByLabelText("Year"), {
      target: { value: "2026" },
    });
    expect(cells()).toEqual([
      ["Figure", "2024", "2026 so far", "Change", "Change %"],
      ["Net worth", "$100,000.00", "$180,000.00", "+$80,000.00", "+80.0%"],
    ]);
  });

  it("swaps the years when one picker takes the other's year", () => {
    serve(YEARS);
    render(<CompareContent />);
    fireEvent.change(screen.getByLabelText("Year"), {
      target: { value: "2024" },
    });
    expect(screen.getByLabelText<HTMLSelectElement>("Year").value).toBe("2024");
    expect(
      screen.getByLabelText<HTMLSelectElement>("Compared with").value,
    ).toBe("2025");
    // The columns stay in time order.
    expect(cells()[0]).toEqual([
      "Figure",
      "2024",
      "2025",
      "Change",
      "Change %",
    ]);
  });

  it("shows one recorded year against a missing one, never $0", () => {
    serve(YEARS.slice(0, 1));
    render(<CompareContent />);
    expect(screen.getByText(YEAR_COMPARE_WORDS.oneYear)).toBeTruthy();
    expect(screen.queryByLabelText("Year")).toBeNull();
    expect(cells()).toEqual([
      ["Figure", "2025 (no record)", "2026 so far", "Change", "Change %"],
      ["Net worth", "Not recorded", "$180,000.00", "\u2014", "\u2014"],
    ]);
  });

  it("says so when no year is recorded, with nothing to pick or print", () => {
    serve([]);
    render(<CompareContent />);
    expect(screen.getByText(YEAR_COMPARE_WORDS.noYears)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  });

  it("prints the page it shows, without the pickers and buttons", () => {
    serve(YEARS);
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<CompareContent />);
    const button = screen.getByRole("button", { name: "Print" });
    fireEvent.click(button);
    expect(print).toHaveBeenCalledOnce();
    const controls = button.closest(".print\\:hidden");
    expect(controls?.contains(screen.getByLabelText("Year"))).toBe(true);
    expect(controls?.contains(screen.getByRole("table"))).toBe(false);
  });
});
