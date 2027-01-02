/** The Budget page's extra-paycheck note: in a month with a third check, its amount is on top of the
 *  page's totals, which leave it out. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { ExtraPaycheckBudgetNote } from "@/components/budget/extra-paycheck-budget-note";

// Paid every other Friday from January 9, 2026: May 2026 has three paydays.
const job = {
  id: 10,
  personId: 1,
  personName: "Priya",
  employerName: "Northwind Clinic",
  startDate: "2020-01-01",
  endDate: null,
  payPeriod: "biweekly" as const,
  anchorPayDate: "2026-01-09",
  extraPaycheckRouting: null,
  netPay: { perCheck: 2100, missing: null },
};
const THIS_MONTH = "+$2,100.00 extra this month, on top of the totals above.";

beforeEach(() => {
  resetTrpcMock();
  setQuery("savings.extraPaycheckRouting.list", [job]);
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("ExtraPaycheckBudgetNote", () => {
  it("in the month of the extra check, says it is on top of the totals", () => {
    vi.setSystemTime(new Date(2026, 4, 15, 12));
    renderWithApp(<ExtraPaycheckBudgetNote />, { role: "viewer" });
    expect(screen.getByText(THIS_MONTH)).toBeInTheDocument();
  });

  it("in another month, only lists the months to expect one", () => {
    vi.setSystemTime(new Date(2026, 5, 15, 12));
    renderWithApp(<ExtraPaycheckBudgetNote />, { role: "viewer" });
    expect(
      screen.getByText(/not counted in the totals above/),
    ).toBeInTheDocument();
    expect(screen.queryByText(THIS_MONTH)).toBeNull();
  });
});
