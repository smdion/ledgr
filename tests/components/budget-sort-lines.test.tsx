/** The Budget page's sorting section: suggestions, and that nothing is saved until one is taken. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { RawItem } from "@/components/budget";

const url = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/budget",
}));

const { SortLinesSection } =
  await import("@/components/budget/sort-lines-section");

const line = (
  id: number,
  subcategory: string,
  overrides: Partial<RawItem> = {},
): RawItem => ({
  id,
  category: "Everyday",
  subcategory,
  amounts: [100, 80],
  isEssential: true,
  countsAs: null,
  contributionAccountId: null,
  ...overrides,
});
const LINES = [
  line(1, "Groceries"),
  line(2, "Fuel"),
  line(3, "Misc"),
  line(4, "Rent", { countsAs: "housing" }),
  line(5, "Roth IRA", { contributionAccountId: 9 }),
];

const onSetCountsAs = vi.fn();
const show = (items = LINES) =>
  render(
    <SortLinesSection
      items={items}
      activeColumn={1}
      numCols={2}
      onSetCountsAs={onSetCountsAs}
      isSaving={false}
    />,
  );
const title = () =>
  screen.getByRole("button", { name: "What does each line count as?" });

beforeEach(() => {
  onSetCountsAs.mockClear();
  url.search = "";
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
});

describe("Budget page, sorting lines", () => {
  it("counts the lines left, without the one linked to a contribution, and saves nothing by opening", () => {
    show();
    expect(screen.getByText("3 of 4 lines not sorted yet")).toBeInTheDocument();
    expect(screen.queryByText("Misc")).toBeNull();
    fireEvent.click(title());
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getAllByText("Everyday · $80.00/mo")).toHaveLength(3);
    expect(screen.getByText("No suggestion")).toBeInTheDocument();
    expect(onSetCountsAs).not.toHaveBeenCalled();
  });

  it("saves one suggestion, one choice, or every suggestion in one save", () => {
    show();
    fireEvent.click(title());
    fireEvent.click(
      screen.getByRole("button", { name: "Accept Food for Groceries" }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Sort Misc" }), {
      target: { value: "not_compared" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Accept 2 suggestions" }),
    );
    expect(onSetCountsAs.mock.calls).toEqual([
      [[{ id: 1, countsAs: "food" }]],
      [[{ id: 3, countsAs: "not_compared" }]],
      [
        [
          { id: 1, countsAs: "food" },
          { id: 2, countsAs: "transportation" },
        ],
      ],
    ]);
  });

  it("opens from the Dashboard's link, and says when every line is sorted", () => {
    url.search = "focus=unsortedBudgetLines";
    const { unmount } = show();
    expect(screen.getByText("Misc")).toBeInTheDocument();
    unmount();
    show([line(4, "Rent", { countsAs: "housing" })]);
    expect(screen.getByText("Every line is sorted")).toBeInTheDocument();
  });

  it("isn't there when nothing is left to sort", () => {
    const { container } = show([line(4, "Rent", { countsAs: "housing" })]);
    expect(container).toBeEmptyDOMElement();
  });
});
