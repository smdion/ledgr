/** The Budget table's "Counts as" column: the chip, its choice, "Set all", and who gets them. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { BudgetTable, type RawItem } from "@/components/budget";
import {
  BudgetPageContext,
  type BudgetPageContextValue,
} from "@/components/budget/budget-page-context";

const line = (
  id: number,
  subcategory: string,
  overrides: Partial<RawItem> = {},
): RawItem => ({
  id,
  category: "Getting around",
  subcategory,
  amounts: [100],
  isEssential: true,
  countsAs: null,
  ...overrides,
});
const LINES = [
  line(1, "Fuel", {
    countsAs: "transportation",
    apiCategoryId: "a1",
    apiCategoryName: "Car: Fuel",
  }),
  line(2, "Parking"),
  line(3, "Brokerage", { contributionAccountId: 9 }),
];

const onSetCountsAs = vi.fn();
beforeEach(() => onSetCountsAs.mockClear());

function show(context: Partial<BudgetPageContextValue> = {}) {
  const noop = vi.fn();
  return render(
    <BudgetPageContext.Provider
      value={{
        profileId: 1,
        cols: ["Standard"],
        activeColumn: 0,
        apiService: null,
        apiSyncedProfile: null,
        apiLinkedColumnIndex: null,
        showApiColumn: false,
        canEdit: true,
        editMode: false,
        setEditMode: noop,
        ...context,
      }}
    >
      <BudgetTable
        visibleCategories={[["Getting around", LINES]]}
        hasMoreCategories={false}
        categoryNames={["Getting around"]}
        getCatTotals={() => [300]}
        layout={{
          effectiveNameColWidth: 192,
          onResizeStart: noop,
          sentinelRef: { current: null },
        }}
        apiActualsMap={new Map()}
        rowHandlers={{
          getDraft: (_id, _column, original) => original,
          setDraft: noop,
          onToggleItemEssential: noop,
          onToggleCategoryEssential: noop,
          onMoveItem: noop,
          onDeleteItem: noop,
          onReorderItem: noop,
          onReorderCategory: noop,
          onSetCountsAs,
          onAddItem: noop,
          addItemPending: false,
          addItemError: null,
          matchContribution: () => null,
          addingItemToCategory: null,
          onSetAddingItemToCategory: noop,
        }}
      />
    </BudgetPageContext.Provider>,
  );
}
const chip = (name: string) => screen.getByRole("button", { name });

describe("Budget table, Counts as", () => {
  it("sets one line from its chip, with no budget app", () => {
    show();
    fireEvent.click(chip("Parking counts as: Not sorted"));
    expect(screen.queryByText(/^Linked to/)).toBeNull();
    fireEvent.change(
      screen.getByRole("combobox", { name: "What Parking counts as" }),
      { target: { value: "transportation" } },
    );
    expect(onSetCountsAs).toHaveBeenCalledWith([
      { id: 2, countsAs: "transportation" },
    ]);
    fireEvent.click(chip("Done"));
    expect(
      screen.queryByRole("combobox", { name: "What Parking counts as" }),
    ).toBeNull();
  });

  it.each([
    ["ynab", "Linked to YNAB"],
    ["actual", "Linked to Actual Budget"],
  ])("shows the %s link beside the choice", (apiService, words) => {
    show({ apiService });
    fireEvent.click(chip("Fuel counts as: Transportation"));
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getByText("Car: Fuel")).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "What Fuel counts as" }),
    ).toHaveValue("transportation");
  });

  it("sets a whole category in one save, without its contribution line", () => {
    show();
    fireEvent.change(
      screen.getByRole("combobox", { name: "Set all in Getting around" }),
      { target: { value: "personal" } },
    );
    expect(onSetCountsAs.mock.calls).toEqual([
      [
        [
          { id: 1, countsAs: "personal" },
          { id: 2, countsAs: "personal" },
        ],
      ],
    ]);
  });

  it("gives a line linked to a contribution no choice", () => {
    show();
    const row = screen.getByText("Brokerage").closest("tr")!;
    expect(within(row).getByText("Contribution")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Brokerage/ })).toBeNull();
  });

  it("is plain text without Budget access", () => {
    show({ canEdit: false });
    expect(screen.getByText("Transportation")).toBeInTheDocument();
    expect(screen.getByText("Not sorted")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /counts as/ })).toBeNull();
  });

  it("isn't part of a What-If, which changes amounts only", () => {
    show({ amountsOnly: true });
    expect(screen.queryByText("Counts as")).toBeNull();
    expect(screen.queryByText("Not sorted")).toBeNull();
  });
});
