/** The Profile settings band's Mix chip: text while locked, a picker of the four mixes that saves
 *  to the profile while editing. There is no growth choice. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationState,
  setQuery,
  utilsCalledPaths,
} from "./trpc-mock";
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
  glidePath: "conservative",
  assetClasses: [],
  rows: [],
  customRows: null,
  stocksNowPercent: 62.6,
  mixIssue: "none",
  rates: {
    rateSource: "table",
    now: { table: "0.081", mix: "0.07" },
    points: [],
  },
  notes: [],
  revision: "r",
};

const CARD = "/profiles?tab=retirement#growth-and-glide-path";
const name = SIMULATION_PRESET_LABELS;

beforeEach(() => {
  resetTrpcMock();
  setQuery("growthModel.get", model);
});

describe("ProfileGrowthChips", () => {
  it("reads as one Mix chip naming the mix and its stock share now", () => {
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.getByText("Mix")).toBeTruthy();
    expect(screen.getByTestId("tip")).toHaveTextContent(
      "The Fixed-return plan grows at your growth rate table.",
    );
    expect(
      screen.getByText(`${name.conservative} · 63% stocks now`),
    ).toBeTruthy();
    expect(screen.queryByText("Growth")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("names the mix alone while it has no stock share today", () => {
    setQuery("growthModel.get", {
      ...model,
      glidePath: "custom",
      stocksNowPercent: null,
    });
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.getByText(name.custom)).toBeTruthy();
  });

  it("shows the growth model's notes", () => {
    setQuery("growthModel.get", { ...model, notes: ["A note to read."] });
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.getByRole("note")).toHaveTextContent("A note to read.");
  });
});

describe("ProfileGrowthChips while editing", () => {
  const edit = () =>
    render(<ProfileGrowthChips retirementProfileId={3} editable />);

  it("offers the four mixes and saves a pick to the profile, refreshing its readers", async () => {
    edit();
    const mix = screen.getByRole("combobox", { name: "Mix" });
    expect(mix).toHaveValue("conservative");
    expect(
      Array.from(mix.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual([name.aggressive, name.default, name.conservative, name.custom]);
    expect(screen.queryByRole("combobox", { name: "Growth" })).toBeNull();
    fireEvent.change(mix, { target: { value: "aggressive" } });
    expect(mutationCalls("growthModel.setGlidePath")).toEqual([
      { retirementProfileId: 3, glidePath: "aggressive" },
    ]);
    await waitFor(() =>
      expect(utilsCalledPaths()).toEqual(
        expect.arrayContaining([
          "growthModel.get.invalidate",
          "growthRates.get.invalidate",
          "systemGlidePaths.list.invalidate",
          "projection.invalidate",
        ]),
      ),
    );
  });

  it("links Custom's rows to the profile when Custom is the pick", () => {
    setQuery("growthModel.get", { ...model, glidePath: "custom" });
    edit();
    expect(
      screen.getByRole("link", { name: "Edit Custom glide path" }),
    ).toHaveAttribute("href", CARD);
  });

  it("shows a refused pick's message with the link to the profile", () => {
    setMutationState("growthModel.setGlidePath", {
      error: { message: "Save one first." },
    });
    edit();
    expect(screen.getByRole("alert")).toHaveTextContent("Save one first.");
    expect(
      screen.getByRole("link", { name: "Edit Custom glide path" }),
    ).toBeTruthy();
  });

  it("clears a refused pick's message when the next save starts", () => {
    const reset = vi.fn();
    setMutationState("growthModel.setGlidePath", {
      error: { message: "Save one first." },
      reset,
    });
    edit();
    fireEvent.change(screen.getByRole("combobox", { name: "Mix" }), {
      target: { value: "default" },
    });
    expect(reset).toHaveBeenCalled();
  });

  it("disables the picker while a save is pending", () => {
    setMutationState("growthModel.setGlidePath", { isPending: true });
    edit();
    expect(screen.getByRole("combobox", { name: "Mix" })).toBeDisabled();
  });
});
