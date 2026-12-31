/** The Employer Match card's big figure names what it is: a year's match, or the match so far. */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmployerMatchCard } from "@/app/(dashboard)/contributions/employer-match-card";

const show = (
  viewMode: "projected" | "blended" | "ytd",
  period: "annual" | "monthly",
) =>
  render(
    <EmployerMatchCard
      totalEmployerMatch={5_250}
      people={[]}
      jointAccountTypes={[]}
      avgPeriodsPerYear={24}
      period={period}
      viewMode={viewMode}
    />,
  );

describe("EmployerMatchCard", () => {
  it.each([
    ["projected", "annual", "/yr"],
    ["blended", "annual", "/yr"],
    ["ytd", "annual", "so far"],
    ["ytd", "monthly", "/mo"],
  ] as const)("%s, %s: %s", (viewMode, period, suffix) => {
    show(viewMode, period);
    expect(screen.getByText(suffix)).toBeInTheDocument();
  });
});
