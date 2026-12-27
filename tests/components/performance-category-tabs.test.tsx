/** The Performance page's rollup tabs: the all-accounts view is named "All accounts". */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CategoryTabs, TabGroup } from "@/components/performance/category-tabs";
import {
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
} from "@/lib/config/display-labels";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

describe("the Basis buttons", () => {
  it("look like the Rollup choices beside them, and stay independent on/off buttons", () => {
    const onToggleUnrealized = vi.fn();
    render(
      <CategoryTabs
        accountTypeCategories={[]}
        parentCategories={[PERF_CATEGORY_ALL, PERF_CATEGORY_RETIREMENT]}
        activeCategory={PERF_CATEGORY_ALL}
        onCategoryChange={vi.fn()}
        showBasis
        onToggleBasis={vi.fn()}
        showUnrealized={false}
        onToggleUnrealized={onToggleUnrealized}
        onlyBasis
        onToggleOnlyBasis={vi.fn()}
        retirementUnsplitYears={[]}
      />,
    );
    const chosen = screen.getByRole("radio", { name: "All accounts" });
    const notChosen = screen.getByRole("radio", { name: "Retirement" });
    const [basis, unrealized, only] = ["Basis", "Unrealized", "Only"].map(
      (name) => screen.getByRole("button", { name }),
    );

    expect(basis?.className).toBe(chosen.className);
    expect(only?.className).toBe(chosen.className);
    expect(unrealized?.className).toBe(notChosen.className);
    expect(basis?.parentElement?.className).toBe(
      chosen.parentElement?.className,
    );

    expect(
      [basis, unrealized, only].map((b) => b?.getAttribute("aria-pressed")),
    ).toEqual(["true", "false", "true"]);
    fireEvent.click(screen.getByRole("button", { name: "Unrealized" }));
    expect(onToggleUnrealized).toHaveBeenCalledOnce();
  });
});

describe("TabGroup", () => {
  it("names the all-accounts rollup 'All accounts' and still selects it by its category", () => {
    const onCategoryChange = vi.fn();
    render(
      <TabGroup
        label="Rollup"
        helpText="Aggregated views across account types"
        categories={[PERF_CATEGORY_ALL, PERF_CATEGORY_RETIREMENT]}
        activeCategory={PERF_CATEGORY_RETIREMENT}
        onCategoryChange={onCategoryChange}
      />,
    );
    expect(screen.queryByText("Portfolio")).toBeNull();
    fireEvent.click(screen.getByText("All accounts"));
    expect(onCategoryChange).toHaveBeenCalledWith(PERF_CATEGORY_ALL);
    expect(screen.getByText("Retirement")).toBeTruthy();
  });
});
