/**
 * The Expenses page's merchant search: it asks for the reading only once a search is made,
 * says how far back it looked (the reading's sentence), and marks the years fetched for the
 * search. No baseline household has a budget API, so the data is invented here.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import {
  resetTrpcMock,
  setQuery,
  queryOptions,
  queryCalls,
  queryRefetch,
} from "./trpc-mock";
import { MerchantSearch } from "@/components/expenses/merchant-search";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const PATH = "projection.readings.getMerchantSpending";
const SENTENCE =
  "Found 3 transactions at the merchant searched, in YNAB from 2024-01-01 through 2026-03-07.";

const box = () => screen.getByLabelText("Merchant");
const button = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Search" });

describe("MerchantSearch", () => {
  beforeEach(() => {
    resetTrpcMock();
    setQuery(PATH, {
      sentence: SENTENCE,
      service: "ynab",
      years: [
        { year: 2026, spent: 41.5, count: 2, source: "cached" },
        { year: 2024, spent: 12, count: 1, source: "fetched" },
      ],
    });
  });

  it("asks nothing until a search, and not for under two letters or digits", () => {
    render(<MerchantSearch thisYear={2026} />);
    fireEvent.change(box(), { target: { value: " a-" } });
    expect(button().disabled).toBe(true);
    fireEvent.submit(box().closest("form")!);
    expect(queryOptions(PATH)).not.toContainEqual({ enabled: true });
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it("searches the synced years, then says how far back it looked", () => {
    render(<MerchantSearch thisYear={2026} />);
    fireEvent.change(box(), { target: { value: "corner cafe" } });
    fireEvent.click(button());
    expect(queryCalls(PATH).at(-1)).toEqual({ search: "corner cafe" });
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(screen.queryByText("Searching…")).toBeNull();
    const table = screen.getByRole("table");
    expect(within(table).getByText("$41.50")).toBeTruthy();
    expect(within(table).getByText("2024 (fetched)")).toBeTruthy();
  });

  it("asks again when the same search is made again", () => {
    render(<MerchantSearch thisYear={2026} />);
    fireEvent.change(box(), { target: { value: "corner cafe" } });
    fireEvent.click(button());
    expect(queryRefetch(PATH)).not.toHaveBeenCalled();
    fireEvent.click(button());
    expect(queryRefetch(PATH)).toHaveBeenCalledTimes(1);
  });

  it("asks for earlier years from the year chosen, up to the lookback cap", () => {
    render(<MerchantSearch thisYear={2026} />);
    const lookBack = screen.getByLabelText("Look back");
    // The synced years' entry is worded from SYNCED_TRANSACTION_YEARS (2).
    expect(within(lookBack).getAllByRole("option")[0]).toHaveTextContent(
      "This year and last",
    );
    expect(
      within(lookBack)
        .getAllByRole("option")
        .map((o) => o.getAttribute("value")),
    ).toEqual([
      "",
      "2024",
      "2023",
      "2022",
      "2021",
      "2020",
      "2019",
      "2018",
      "2017",
    ]);
    fireEvent.change(box(), { target: { value: "corner cafe" } });
    fireEvent.change(lookBack, { target: { value: "2022" } });
    fireEvent.click(button());
    expect(queryCalls(PATH).at(-1)).toEqual({
      search: "corner cafe",
      fromYear: 2022,
    });
  });
});
