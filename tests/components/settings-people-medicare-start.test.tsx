import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";

// Settings → People's Medicare month: the column shows each person's, or that
// it starts at 65, and the form saves it or clears it.

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { PeopleSettings } from "@/components/settings/people";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

const person = (id: number, name: string, medicareStart: string | null) => ({
  id,
  name,
  dateOfBirth: "1961-06-10",
  isPrimaryUser: id === 1,
  spousePersonId: null,
  medicarePartD: true,
  medicareStart,
});

/** A person's row, by the Name cell (the Spouse cell names the other). */
const row = (name: string) =>
  screen
    .getAllByRole("row")
    .find((r) => r.querySelectorAll("td")[1]?.textContent === name)!;

/** Opens a person's form and saves it with this month in the field. */
function saveMonth(name: string, month: string) {
  fireEvent.click(within(row(name)).getByText("Edit"));
  fireEvent.change(screen.getByLabelText("Medicare starts (optional)"), {
    target: { value: month },
  });
  fireEvent.click(screen.getByText("Update"));
}

const savedMonths = () =>
  mutationCalls("people.update").map(
    (input) => (input as { medicareStart: string | null }).medicareStart,
  );

describe("PeopleSettings: when Medicare starts", () => {
  beforeEach(() => {
    resetTrpcMock();
    setQuery("people.list", [
      person(1, "Ann", null),
      person(2, "Ben", "2028-03"),
    ]);
    renderWithApp(<PeopleSettings />, { role: "admin" });
  });

  it("the column shows the month entered, or that it starts at 65", () => {
    expect(within(row("Ann")).getByText("At 65")).toBeInTheDocument();
    expect(within(row("Ben")).getByText("Mar 2028")).toBeInTheDocument();
  });

  it("an edit saves a month", () => {
    saveMonth("Ann", "2027-09");
    expect(savedMonths()).toEqual(["2027-09"]);
  });

  it("an emptied month is saved as none", () => {
    saveMonth("Ben", "");
    expect(savedMonths()).toEqual([null]);
  });
});
