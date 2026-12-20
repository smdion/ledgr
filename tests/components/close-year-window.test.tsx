/** The "Close <year>" window: what it shows before and after Dec 31, and what it saves. */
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
  income: { estimate: null, known: [], missing: [] },
  loanNotes: [],
};

const show = (year = 2026) => {
  const onClose = vi.fn();
  render(
    <CloseYearWindow
      year={year}
      annualRows={[]}
      accountRows={[]}
      onClose={onClose}
    />,
  );
  return onClose;
};
const dialog = () => screen.getByRole("dialog", { name: "Close 2026" });
const button = (name: string) => screen.getByRole("button", { name });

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
  it("closes the year, and then itself", () => {
    const onClose = show();
    fireEvent.click(button("Close 2026"));
    expect(mutationCalls("performance.finalizeYear")).toEqual([{ year: 2026 }]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("counts the linked accounts its figures leave out", () => {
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
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button("Close window")).toBeDisabled();
    expect(button("Closing...")).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
