/** The "Close <year>" window: the figures it shows, what can be corrected, and what it saves. */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import {
  mutationCalls,
  resetTrpcMock,
  setMutationState,
  setQuery,
} from "./trpc-mock";
import { CloseYearWindow } from "@/components/performance/close-year-window";

const found = {
  cash: 24000,
  cashFetchedOn: null,
  houseValue: 400000,
  mortgageBalance: 180000,
  otherAssets: 12000,
  otherLiabilities: 3500,
  missing: { cashAccounts: 0, creditCards: 0 },
  income: {
    estimate: 105000,
    known: [{ name: "Alex", amount: 105000 }],
    missing: [] as string[],
  },
  loanNotes: [],
};

const show = () => {
  const onClose = vi.fn();
  render(
    <CloseYearWindow
      year={2026}
      annualRows={[]}
      accountRows={[]}
      onClose={onClose}
    />,
  );
  return onClose;
};
const dialog = () => screen.getByRole("dialog", { name: "Close 2026" });
const button = (name: string) => screen.getByRole("button", { name });
const box = (name: string | RegExp) => screen.getByRole("textbox", { name });
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(box(name), { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 8, 12));
  setQuery("performance.getYearCloseFigures", found);
});
afterEach(() => {
  cleanup();
  resetTrpcMock();
  vi.useRealTimers();
});

describe("CloseYearWindow", () => {
  it("closes with the figures shown, typed commas and all", () => {
    const onClose = show();
    type("Cash", "1,200");
    fireEvent.click(button("Continue"));
    // 1,200 + 400,000 + 12,000 - 180,000 - 3,500
    expect(dialog()).toHaveTextContent("$229,700.00");
    fireEvent.click(button("Close 2026"));
    expect(mutationCalls("performance.finalizeYear")).toEqual([
      {
        year: 2026,
        figures: {
          cash: "1200",
          houseValue: "400000.00",
          otherLiabilities: "3500.00",
          grossIncome: "105000.00",
        },
      },
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a blank income isn't known, and a typed 0 is $0", () => {
    show();
    type(/gross income/, " ");
    fireEvent.click(button("Continue"));
    expect(dialog()).toHaveTextContent("Gross income: not recorded");
    fireEvent.click(button("Back"));
    type(/gross income/, "0");
    fireEvent.click(button("Continue"));
    expect(dialog()).toHaveTextContent("Gross income: $0.00");
  });

  it("names each box that isn't a number, and waits for it", () => {
    show();
    type("Cash", "");
    type("Other debts", "12k");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Not a number: Cash, Other debts",
    );
    expect(button("Continue")).toBeDisabled();
  });

  it("says whose pay is missing, and leaves the income blank", () => {
    setQuery("performance.getYearCloseFigures", {
      ...found,
      income: {
        estimate: null,
        known: [{ name: "Alex", amount: 105000 }],
        missing: ["Sam"],
      },
    });
    show();
    expect(dialog()).toHaveTextContent(
      "Ledgr has $105,000 for Alex, but no 2026 pay for Sam. Enter the total if you know it.",
    );
    expect(box(/gross income/)).toHaveValue("");
    expect(button("Continue")).toBeEnabled();
  });

  it("shows the mortgage, with nothing to edit", () => {
    show();
    expect(dialog()).toHaveTextContent("$180,000.00");
    expect(screen.getAllByRole("textbox")).toHaveLength(4);
    expect(screen.queryByRole("textbox", { name: "Mortgage" })).toBeNull();
  });

  it("counts the linked accounts its figures leave out, and still closes", () => {
    setQuery("performance.getYearCloseFigures", {
      ...found,
      missing: { cashAccounts: 2, creditCards: 1 },
    });
    show();
    expect(dialog()).toHaveTextContent(
      "2 linked cash accounts aren't in your budget app's list",
    );
    expect(dialog()).toHaveTextContent(
      "1 linked credit card isn't in your budget app's list",
    );
    fireEvent.click(button("Continue"));
    expect(button("Close 2026")).toBeEnabled();
  });

  it("Escape closes it, and a click outside doesn't lose what it holds", () => {
    const onClose = show();
    fireEvent.click(screen.getByRole("presentation"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open while the year is being closed", () => {
    setMutationState("performance.finalizeYear", { isPending: true });
    const onClose = show();
    fireEvent.click(button("Continue"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button("Close window")).toBeDisabled();
    expect(button("Closing...")).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
