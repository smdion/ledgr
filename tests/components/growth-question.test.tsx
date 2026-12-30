/** The question each Retirement Profile without a growth choice gets: what it ran on until now, the
 *  six choices with none marked, and one save per profile. Invented profiles only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";
import type {
  ProfileGrowthModel,
  UnansweredGrowth,
} from "@/lib/config/growth-model.schema";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const user = vi.hoisted(() => ({ canEdit: true }));
vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({}),
  hasPermission: () => user.canEdit,
  isAdmin: () => user.canEdit,
}));

const { GrowthQuestion } = await import("@/components/growth/growth-question");

const unanswered: UnansweredGrowth = {
  profiles: [
    { id: 3, name: "Retire at 60", simulation: "default", needRows: [] },
    {
      id: 7,
      name: "Retire at 65",
      simulation: null,
      needRows: ["custom", "typedRates"],
    },
  ],
  typedRates: false,
};

const unansweredModel: ProfileGrowthModel = {
  retirementProfileId: 7,
  growthChoice: null,
  assetClasses: [{ id: 1, name: "Stocks", isActive: true }],
  rows: [],
  customRows: null,
  customStart: [{ age: 40, allocations: [{ assetClassId: 1, share: 1 }] }],
  typedRates: { rows: [], usedBy: 0, revision: "t0" },
  needRows: ["custom", "typedRates"],
  source: null,
  limitedAges: null,
  stocksNowPercent: null,
  mixIssue: "no_choice",
  rates: [],
  notes: [],
  revision: "r0",
  returns: { source: "history", unusedBecause: null },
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
    expect(within(choices).getAllByRole("radio")).toHaveLength(6);
    expect(within(choices).queryByRole("radio", { checked: true })).toBeNull();
    expect(
      screen.queryByText(/The growth rates you typed are kept/),
    ).toBeNull();
  });

  it("saves the pick to its own profile", () => {
    render(<GrowthQuestion />);
    const [, second] = screen.getAllByRole("listitem");
    fireEvent.click(within(second!).getByText("Money Guy"));
    expect(mutationCalls("growthModel.setGrowthChoice")).toEqual([
      { retirementProfileId: 7, growthChoice: "moneyGuy" },
    ]);
  });

  it("tells a household that typed growth rates that they are kept, and which choice uses them", () => {
    setQuery("growthModel.listUnanswered", { ...unanswered, typedRates: true });
    render(<GrowthQuestion />);
    const [first] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent(
      "its plan grew at the growth rates you typed in Settings",
    );
    expect(
      screen.getByText(
        "The growth rates you typed are kept. To go on growing at them, choose Your rates by age: the Simulation then uses them too.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(first!).getByText("Your rates by age"));
    expect(mutationCalls("growthModel.setGrowthChoice")).toEqual([
      { retirementProfileId: 3, growthChoice: "typedRates" },
    ]);
  });

  it("a choice whose rows aren't saved opens its editor, and the save makes the choice", () => {
    setQuery("growthModel.get", unansweredModel);
    render(<GrowthQuestion />);
    const second = screen.getAllByRole("listitem")[1]!;
    fireEvent.click(within(second).getByText("Your rates by age"));
    expect(
      screen.getByText(
        "This choice isn't made yet. Save a rate for the primary person's age today, and the profile grows at your rates.",
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("From age"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Growth rate (%)"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByText("Add"));
    expect(mutationCalls("growthModel.setGrowthChoice")).toEqual([]);
    expect(mutationCalls("growthModel.saveTypedRates")).toEqual([
      {
        retirementProfileId: 7,
        rows: [{ age: 0, rate: "0.07" }],
        expectedRevision: "t0",
      },
    ]);
    // Custom works the same way, from the mix it starts on.
    fireEvent.click(within(second).getByText("Custom"));
    fireEvent.click(screen.getByText("Save"));
    expect(mutationCalls("growthModel.saveCustomGlidePath")).toEqual([
      {
        retirementProfileId: 7,
        rows: unansweredModel.customStart,
        expectedRevision: "r0",
      },
    ]);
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
