/**
 * The Levels of Wealth card: the level, the way to the next one, and the nine steps under the
 * level each leads to. What it says is tested in tests/pure/advice/milestones/wealth-levels.test.ts.
 */
import { afterEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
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
  it("groups the nine steps as Money Guy's table does", () => {
    show(building());
    const groups = screen
      .getAllByRole("heading", { level: 4 })
      .map((heading) => [
        heading.textContent,
        within(heading.parentElement!)
          .getAllByRole("listitem")
          .map((li) => Number(/Step (\d)/.exec(li.textContent ?? "")?.[1])),
      ]);
    expect(groups).toEqual([
      ["The way to level 2", [1, 2, 3, 4]],
      ["The way to level 3", [5]],
      ["The way to level 4", [6, 7]],
      ["The way to level 5", [8, 9]],
    ]);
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
        // A level's name beside its figure, on a phone only (sm:block).
        "grid-cols-[8.5em_minmax(0,1fr)]",
        "sm:grid-cols-5",
        "sm:auto-cols-fr",
        "sm:grid-flow-col",
        "xl:grid-cols-[4fr_1fr_2fr_2fr]",
      ]),
    );
  });

  it("hides every amount in privacy mode", () => {
    setPrivacyMode(true);
    const { container } = show(aheadWithAGap());
    expect(container.textContent).not.toMatch(/\$\d/);
  });
});
