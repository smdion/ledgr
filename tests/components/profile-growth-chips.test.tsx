/** The Profile settings band's Growth choice chip: text while locked, a picker of the six choices
 *  that saves to the profile while editing. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationState,
  setQuery,
  utilsCalledPaths,
} from "./trpc-mock";
import { trpc } from "@/lib/trpc";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => (
    <span data-testid="tip">{text}</span>
  ),
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const { ProfileGrowthChips } =
  await import("@/components/growth/profile-growth-chips");

const model: ProfileGrowthModel = {
  retirementProfileId: 3,
  growthChoice: "conservative",
  assetClasses: [],
  rows: [],
  customRows: null,
  customStart: [],
  typedRates: { rows: [], usedBy: 0, revision: "t" },
  needRows: [],
  source: null,
  limitedAges: null,
  stocksNowPercent: 62.6,
  mixIssue: "none",
  rates: [],
  notes: [],
  revision: "r",
  returns: { source: "history", unusedBecause: null },
};

const CARD = "/profiles?tab=retirement#growth-and-glide-path";
const name = SIMULATION_PRESET_LABELS;

/** The chip as the band renders it, with the page's read of the profile's growth model. */
function Chips(props: { editable: boolean; isPlaceholderData?: boolean }) {
  const { data } = trpc.growthModel.get.useQuery({ retirementProfileId: 3 });
  const isPlaceholderData = props.isPlaceholderData ?? false;
  return (
    <ProfileGrowthChips
      retirementProfileId={3}
      editable={props.editable}
      growth={{ data, isPlaceholderData }}
    />
  );
}

beforeEach(() => {
  resetTrpcMock();
  setQuery("growthModel.get", model);
});

describe("ProfileGrowthChips", () => {
  it("reads as a Growth choice chip naming the mix and its stock share now, and a Returns chip", () => {
    render(<Chips editable={false} />);
    expect(screen.getByText("Growth choice")).toBeTruthy();
    const [choiceTip, returnsTip] = screen.getAllByTestId("tip");
    expect(choiceTip).toHaveTextContent(
      "the Simulation's returns swing around the same rate",
    );
    expect(returnsTip).toHaveTextContent("for the plan and the Simulation");
    expect(screen.getByText("Market history (1961–2026)")).toBeTruthy();
    expect(
      screen.getByText(`${name.conservative} · 63% stocks now`),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("names the mix alone while it has no stock share today", () => {
    setQuery("growthModel.get", {
      ...model,
      growthChoice: "custom",
      stocksNowPercent: null,
    });
    render(<Chips editable={false} />);
    expect(screen.getByText(name.custom)).toBeTruthy();
  });

  it("says when no choice is made, and offers the six without marking one", () => {
    setQuery("growthModel.get", {
      ...model,
      growthChoice: null,
      stocksNowPercent: null,
    });
    const view = render(<Chips editable={false} />);
    expect(screen.getByText("Not chosen yet")).toBeTruthy();
    view.unmount();
    render(<Chips editable />);
    const choice = screen.getByRole("combobox", { name: "Growth choice" });
    expect(choice).toHaveDisplayValue("Not chosen yet");
    expect(choice.querySelectorAll("option:not([disabled])")).toHaveLength(6);
  });

  it("shows the growth model's notes", () => {
    setQuery("growthModel.get", { ...model, notes: ["A note to read."] });
    render(<Chips editable={false} />);
    expect(screen.getByRole("note")).toHaveTextContent("A note to read.");
  });
});

describe("ProfileGrowthChips while editing", () => {
  const edit = () => render(<Chips editable />);

  it("offers the six choices and saves a pick to the profile, refreshing its readers", async () => {
    edit();
    const mix = screen.getByRole("combobox", { name: "Growth choice" });
    expect(mix).toHaveValue("conservative");
    expect(
      Array.from(mix.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual([
      name.aggressive,
      name.default,
      name.conservative,
      name.moneyGuy,
      name.custom,
      name.typedRates,
    ]);
    fireEvent.change(mix, { target: { value: "aggressive" } });
    expect(mutationCalls("growthModel.setGrowthChoice")).toEqual([
      { retirementProfileId: 3, growthChoice: "aggressive" },
    ]);
    await waitFor(() =>
      expect(utilsCalledPaths()).toEqual(
        expect.arrayContaining([
          "growthModel.get.invalidate",
          "growthModel.listUnanswered.invalidate",
          "systemGlidePaths.list.invalidate",
          "projection.invalidate",
        ]),
      ),
    );
  });

  it("offers the two returns and saves a pick to the profile; greys them while the run doesn't take them", () => {
    const view = edit();
    const returns = screen.getByRole("combobox", { name: "Returns" });
    expect(returns).toHaveValue("history");
    expect(
      Array.from(returns.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual(["Market history (1961–2026)", "Vanguard's forecast"]);
    fireEvent.change(returns, { target: { value: "forecast" } });
    expect(mutationCalls("growthModel.setReturnSource")).toEqual([
      { retirementProfileId: 3, returnSource: "forecast" },
    ]);
    view.unmount();
    setQuery("growthModel.get", {
      ...model,
      returns: { source: "history", unusedBecause: "moneyGuy" },
    });
    edit();
    expect(screen.getByRole("combobox", { name: "Returns" })).toBeDisabled();
    expect(
      screen.getByText(/Not used: Money Guy grows at its own rates\./),
    ).toBeTruthy();
  });

  it.each([
    ["custom", "Edit Custom glide path"],
    ["typedRates", "Edit your rates by age"],
  ] as const)(
    "links the choice's own rows to the profile (%s)",
    (growthChoice, link) => {
      setQuery("growthModel.get", { ...model, growthChoice });
      edit();
      expect(screen.getByRole("link", { name: link })).toHaveAttribute(
        "href",
        CARD,
      );
    },
  );

  it("shows a refused pick's message with the link to the profile", () => {
    setMutationState("growthModel.setGrowthChoice", {
      error: { message: "Save one first." },
    });
    edit();
    expect(screen.getByRole("alert")).toHaveTextContent("Save one first.");
    expect(
      screen.getByRole("link", {
        name: "Open the growth choice on the profile",
      }),
    ).toHaveAttribute("href", CARD);
  });

  it("clears a refused pick's message when the next save starts", () => {
    const reset = vi.fn();
    setMutationState("growthModel.setGrowthChoice", {
      error: { message: "Save one first." },
      reset,
    });
    edit();
    fireEvent.change(screen.getByRole("combobox", { name: "Growth choice" }), {
      target: { value: "default" },
    });
    expect(reset).toHaveBeenCalled();
  });

  it("disables the picker while a save is pending", () => {
    setMutationState("growthModel.setGrowthChoice", { isPending: true });
    edit();
    expect(
      screen.getByRole("combobox", { name: "Growth choice" }),
    ).toBeDisabled();
  });

  it("disables the picker while it shows the last profile's model (a switch)", () => {
    render(<Chips editable isPlaceholderData />);
    expect(
      screen.getByRole("combobox", { name: "Growth choice" }),
    ).toBeDisabled();
  });
});
