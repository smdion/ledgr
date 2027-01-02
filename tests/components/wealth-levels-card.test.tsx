/**
 * The Financial Order of Operations and Levels of Wealth cards: the nine steps in order, the level,
 * and the way to the next one. What they say is tested in
 * tests/pure/advice/milestones/wealth-levels.test.ts.
 */
import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { OrderOfOperationsCard } from "@/components/milestones/order-of-operations-card";
import { WealthLevelsCard } from "@/components/milestones/wealth-levels-card";
import {
  evaluateMilestones,
  type MilestoneInput,
} from "@/lib/pure/advice/milestones/milestones";
import { wealthLevels } from "@/lib/pure/advice/milestones/wealth-levels";
import { MONEY_GUY_NAPKIN_SOURCE } from "@/lib/config/milestones";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import {
  aheadWithAGap,
  building,
  retired,
  startingOut,
} from "../fixtures/wealth-levels";
import { renderWithApp } from "../helpers/render-with-app";

const show = (input: MilestoneInput) => {
  const results = evaluateMilestones(input);
  const facts = { input, results, levels: wealthLevels(input, results)! };
  return renderWithApp(
    <>
      <OrderOfOperationsCard facts={facts} extrasOf={() => ({})} />
      <WealthLevelsCard facts={facts} />
    </>,
    { role: "viewer" },
  );
};
const itemsOf = (list: string) =>
  within(screen.getByRole("list", { name: list })).getAllByRole("listitem");

afterEach(() => setPrivacyMode(false));

describe("the two cards", () => {
  it("show all nine steps in order, then the five levels, with equal headlines", () => {
    show(building());
    expect(
      itemsOf("Steps").map((li) => /Step (\d)/.exec(li.textContent ?? "")?.[1]),
    ).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(itemsOf("Levels")).toHaveLength(5);
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["Financial Order of Operations", "Levels of Wealth"]);
    expect(screen.getByText("4 of 9 steps done").className).toContain(
      "text-2xl",
    );
    expect(screen.getByText("Level 2: Strategy").className).toContain(
      "text-2xl",
    );
    expect(
      screen.getByText("Next dollar: step 5, Roth IRA & HSA"),
    ).toBeInTheDocument();
  });

  it("mark the step and the level the household is on, and name the bar", () => {
    const { container } = show(building());
    const marked = [...container.querySelectorAll("[aria-current=step]")];
    expect(marked.map((li) => li.textContent)).toEqual([
      "Open: Step 5Roth IRA & HSANext dollarUnder way · $4,500 of $7,500",
      "Done: Level 2StrategyYou're here4 months in cash",
    ]);
    expect(
      screen.getByRole("progressbar", { name: "To level 3, Security" }),
    ).toHaveAttribute("aria-valuenow", "76");
  });

  it("open a step into how it is figured", () => {
    show(building());
    const step = screen.getByRole("button", { name: /Employer match/ });
    expect(step).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(step);
    expect(step).toHaveAttribute("aria-expanded", "true");
    expect(step.closest("li")).toHaveTextContent(
      "Money Guy · Financial Order of Operations",
    );
  });

  it("show the gap only when an early step is open", () => {
    const { unmount } = show(aheadWithAGap());
    expect(screen.getByText(/^One early step is still open/)).toBeVisible();
    unmount();
    show(building());
    expect(screen.queryByText(/still open/)).toBeNull();
  });

  it("work for a household starting out, and have no bar at the last level", () => {
    const { unmount } = show(startingOut());
    expect(screen.getByText("2 of 9 steps done")).toBeInTheDocument();
    expect(screen.getByText("Level 1: Stability")).toBeInTheDocument();
    unmount();
    show(retired());
    expect(
      screen.getByText("You've reached the last level."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("list what the next level asks for, each done or open in words too", () => {
    show(building());
    expect(itemsOf("To level 3, Security").map((li) => li.textContent)).toEqual(
      [
        "Done: Save at least 15% of gross pay. You do.",
        "Open: Have $350,000 in investments and cash: a year of saving, employer match included ($28,000), divided by 8% growth. You have $265,000.",
      ],
    );
    expect(
      screen.getByRole("link", {
        name: "There Are 5 Stages of Wealth Building",
      }),
    ).toHaveAttribute("href", MONEY_GUY_NAPKIN_SOURCE.url);
  });

  it("hide every amount in privacy mode", () => {
    setPrivacyMode(true);
    const { container } = show(aheadWithAGap());
    expect(container.textContent).not.toMatch(/\$\d/);
  });
});
