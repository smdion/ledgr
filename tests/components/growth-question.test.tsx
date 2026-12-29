/** The question each Retirement Profile without a growth choice gets: what it ran on until now, the
 *  five choices with none marked, and one save per profile. Invented profiles only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";
import type { UnansweredGrowth } from "@/lib/config/growth-model.schema";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const user = vi.hoisted(() => ({ canEdit: true }));
vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({}),
  hasPermission: () => user.canEdit,
}));

const { GrowthQuestion } = await import("@/components/growth/growth-question");

const unanswered: UnansweredGrowth = {
  profiles: [
    { id: 3, name: "Retire at 60", simulation: "default" },
    { id: 7, name: "Retire at 65", simulation: null },
  ],
  typedRates: false,
};

beforeEach(() => {
  resetTrpcMock();
  user.canEdit = true;
  setQuery("growthModel.listUnanswered", unanswered);
});

describe("GrowthQuestion", () => {
  it("asks about each profile, says what it ran on, and marks no choice", () => {
    render(<GrowthQuestion />);
    expect(
      screen.getByRole("heading", {
        name: "What should each Retirement profile grow at?",
      }),
    ).toBeTruthy();
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent(
      "Retire at 60 Until now, its plan grew at yearly rates based on Money Guy's, and its Simulation ran on the Balanced mix.",
    );
    expect(second).toHaveTextContent(
      "Retire at 65 Until now, its plan grew at yearly rates based on Money Guy's.",
    );
    const choices = within(first!).getByRole("radiogroup", {
      name: "Growth choice for Retire at 60",
    });
    expect(within(choices).getAllByRole("radio")).toHaveLength(5);
    expect(within(choices).queryByRole("radio", { checked: true })).toBeNull();
    expect(screen.queryByText(/typed by age/)).toBeNull();
  });

  it("saves the pick to its own profile", () => {
    render(<GrowthQuestion />);
    const [, second] = screen.getAllByRole("listitem");
    fireEvent.click(within(second!).getByText("Money Guy"));
    expect(mutationCalls("growthModel.setGrowthChoice")).toEqual([
      { retirementProfileId: 7, growthChoice: "moneyGuy" },
    ]);
  });

  it("tells a household that typed growth rates that they are no longer used", () => {
    setQuery("growthModel.listUnanswered", { ...unanswered, typedRates: true });
    render(<GrowthQuestion />);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent(
      "its plan grew at the growth rates you typed in Settings",
    );
    expect(
      screen.getByText(/^Growth rates typed by age are no longer used\./),
    ).toBeTruthy();
  });

  it("shows someone who can't edit the question with no choices", () => {
    user.canEdit = false;
    render(<GrowthQuestion />);
    expect(screen.getByText("An admin can choose.")).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("shows nothing once every profile has a choice", () => {
    setQuery("growthModel.listUnanswered", { profiles: [], typedRates: true });
    const { container } = render(<GrowthQuestion />);
    expect(container).toBeEmptyDOMElement();
  });
});
