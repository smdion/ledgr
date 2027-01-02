/**
 * The Levels of Wealth card: the level, the way to the next one, and the nine steps
 * apart from them. What it says is tested in tests/pure/advice/milestones/wealth-levels.test.ts.
 */
import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { WealthLevelsCard } from "@/components/milestones/wealth-levels-card";
import {
  evaluateMilestones,
  type MilestoneInput,
} from "@/lib/pure/advice/milestones/milestones";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import { aheadWithAGap, building, retired } from "../fixtures/wealth-levels";
import { renderWithApp } from "../helpers/render-with-app";

const show = (input: MilestoneInput) =>
  renderWithApp(
    <WealthLevelsCard input={input} results={evaluateMilestones(input)} />,
    { role: "viewer" },
  );

afterEach(() => setPrivacyMode(false));

describe("WealthLevelsCard", () => {
  it("shows the levels, then the steps not done, each under its own heading", () => {
    show(building());
    const stepsShown = () =>
      within(screen.getByRole("list", { name: "Steps" }))
        .getAllByRole("listitem")
        .map((li) => Number(/Step (\d)/.exec(li.textContent ?? "")?.[1]));
    expect(stepsShown()).toEqual([5, 6, 7, 8, 9]);
    fireEvent.click(screen.getByRole("button", { name: "Show all 9 steps" }));
    expect(stepsShown()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(
      screen
        .getAllByRole("heading", { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Your level: what you've built up",
      "Order of Operations: where your next dollar goes",
    ]);
    expect(screen.getByText("4 of 9 steps done")).toBeInTheDocument();
    expect(
      screen.getByText("Next dollar: step 5, Roth IRA & HSA"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Level names: The Money Guy Show. Level 4 uses their test; Ledgr chose the others. Step zero is generosity. The Bogleheads' investing order is much the same, and they stress it's a guide, not a rule.",
      ),
    ).toBeInTheDocument();
  });

  it("marks the level and the step the household is on, and names the bar", () => {
    const { container } = show(building());
    const marked = [...container.querySelectorAll("[aria-current=step]")];
    expect(marked.map((li) => li.textContent)).toEqual([
      "2. Strategy4 months in cash",
      "Step 5 · Under wayRoth IRA & HSA$4,500 of $7,500",
    ]);
    expect(
      screen.getByRole("progressbar", { name: "To level 3, Security" }),
    ).toHaveAttribute("aria-valuenow", "76");
  });

  it("shows the gap only when an early step is open", () => {
    const { unmount } = show(aheadWithAGap());
    expect(screen.getByText(/^One early step is still open/)).toBeVisible();
    unmount();
    show(building());
    expect(screen.queryByText(/still open/)).toBeNull();
  });

  it("has no bar at the last level", () => {
    show(retired());
    expect(
      screen.getByText("You've reached the last level."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("is one column at phone width: every row of columns waits for a wider screen", () => {
    const { container } = show(aheadWithAGap());
    const columns = [...container.querySelectorAll("*")]
      .flatMap((el) => [...el.classList])
      .filter((name) => /grid-(cols|flow)|auto-cols/.test(name));
    expect(new Set(columns)).toEqual(
      new Set([
        // A tile's name beside its figure, on a phone only (sm:block).
        "grid-cols-[9.5rem_minmax(0,1fr)]",
        "sm:grid-cols-5",
        "sm:grid-cols-3",
        "@min-[92rem]:grid-cols-9",
      ]),
    );
  });

  it("lists what the next level asks for, each done or open in words too", () => {
    show(building());
    const list = screen.getByRole("list", { name: "To level 3, Security" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "Done: Save at least 15% of gross pay. You do.",
      "Open: Have $350,000 invested. You have $265,000. At that size, a year of growth at 8% matches the $28,000 you save.",
    ]);
  });

  it("hides every amount in privacy mode", () => {
    setPrivacyMode(true);
    const { container } = show(aheadWithAGap());
    expect(container.textContent).not.toMatch(/\$\d/);
  });
});
