/** The budget line's category picker says why its list is empty: nothing synced, or no match. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { ApiCategoryPicker } from "@/components/budget/api-category-picker";

const NO_MATCH = "No categories match your search.";
const NOT_SYNCED = "No categories. Sync budget API first.";

type Groups = { name: string; categories: { id: string; name: string }[] }[];

const show = (groups: Groups) => {
  setQuery("budget.listApiCategories", { groups });
  renderWithApp(
    <ApiCategoryPicker
      budgetItemId={1}
      anchorRect={new DOMRect()}
      onClose={() => {}}
    />,
    { role: "admin" },
  );
  fireEvent.change(screen.getByLabelText("Search API categories"), {
    target: { value: "zoo" },
  });
};

beforeEach(() => {
  resetTrpcMock();
  setQuery("sync.getActiveBudgetApi", "actual");
});

describe("ApiCategoryPicker with nothing to list", () => {
  it("says no category matches a search", () => {
    show([{ name: "Bills", categories: [{ id: "c", name: "Water" }] }]);
    expect(screen.getByText(NO_MATCH)).toBeInTheDocument();
  });

  it("says to sync first when there are no categories", () => {
    show([]);
    expect(screen.getByText(NOT_SYNCED)).toBeInTheDocument();
    expect(screen.queryByText(NO_MATCH)).toBeNull();
  });
});
