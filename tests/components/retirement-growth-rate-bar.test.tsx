/** The Growth rate panel's bar runs from today's age to the plan's end, each rate as wide as its years. */
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { GlidePathSection } from "@/components/retirement/sections/glide-path";

const summary = {
  currentAge: 40,
  currentRate: 0.08,
  retirementRate: 0.08,
  postRetirementRates: [
    { fromAge: 61, toAge: 64, rate: 0.083 },
    { fromAge: 65, toAge: 92, rate: 0.056 },
  ],
  avgAccumulation: 0.08,
};

describe("the Growth rate bar", () => {
  it("shows the plan's ages when one rate holds at every age", () => {
    renderWithApp(
      <GlidePathSection
        returnRateSummary={{ ...summary, schedule: [{ age: 0, rate: 0.08 }] }}
        settings={{ endAge: 92 }}
      />,
      { role: "admin" },
    );
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.getByText("92")).toBeInTheDocument();
    expect(screen.getByTitle("Ages 40–92: 8.0%")).toBeInTheDocument();
    expect(screen.getByText("8.3%, then 5.6% from 65")).toBeInTheDocument();
  });

  it("gives a rate that lasts 25 years more room than one that lasts 5", () => {
    renderWithApp(
      <GlidePathSection
        returnRateSummary={{
          ...summary,
          schedule: [
            { age: 40, rate: 0.08 },
            { age: 65, rate: 0.055 },
          ],
        }}
        settings={{ endAge: 69 }}
      />,
      { role: "admin" },
    );
    expect(screen.getByTitle("Ages 40–64: 8.0%")).toHaveStyle({ flexGrow: 25 });
    expect(screen.getByTitle("Ages 65–69: 5.5%")).toHaveStyle({ flexGrow: 5 });
  });
});
