/** A household savings rate card: the rate, or "No pay yet" before the year's first check. */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  PersonSavingsRate,
  SavingsRateCard,
} from "@/app/(dashboard)/contributions/savings-rate-card";

const card = (noPayYet: boolean) =>
  render(
    <SavingsRateCard
      label="Total Savings"
      rate={noPayYet ? 0 : 0.13}
      rateAlt={noPayYet ? 0 : 0.1}
      altLabel="w/o match"
      noPayYet={noPayYet}
      amount={3000}
      pl="/yr"
      color="bg-blue-500"
    />,
  );

describe("SavingsRateCard", () => {
  it("shows the rate, and the other side of the match switch", () => {
    card(false);
    expect(screen.getByText("13%")).toBeTruthy();
    expect(screen.getByText("(10% w/o match)")).toBeTruthy();
    expect(screen.queryByText("No pay yet")).toBeNull();
  });

  it("says there is no pay yet, with the dollars in so far and no 0%", () => {
    card(true);
    expect(screen.getByText("No pay yet")).toBeTruthy();
    expect(screen.getByText(/\$3,000/)).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});

describe("PersonSavingsRate", () => {
  const paid = { rate: 0.13, noPayYet: false };
  it.each([
    ["their rate", paid, 50_000, "Savings rate: 13% (w/ match)"],
    [
      "no pay yet this year",
      { rate: 0, noPayYet: true },
      0,
      "Savings rate: No pay yet",
    ],
    ["nothing with no pay at all", { rate: 0, noPayYet: false }, 0, ""],
    ["a dash until the rate loads", undefined, 1, "Savings rate: — (w/ match)"],
  ])("shows %s", (_, own, pay, text) => {
    const { container } = render(
      <PersonSavingsRate own={own} pay={pay} excludeMatch={false} />,
    );
    expect(container.textContent).toBe(text);
  });
});
