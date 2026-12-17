/** The Profile settings band's Growth chip: text while locked, the growth and glide path pickers
 *  that save to the profile while editing. Invented data only. */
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
  growth: "table",
  assetClasses: [],
  rows: [],
  customRows: null,
  mixIssue: "none",
  rates: {
    source: "table",
    rateSource: "table",
    shape: "step",
    now: { table: "0.081", mix: null },
    points: [],
  },
  notes: [],
  revision: "r",
};

const CARD = "/profiles?tab=retirement#growth-and-glide-path";

beforeEach(() => {
  resetTrpcMock();
  setQuery("growthModel.get", model);
});

describe("ProfileGrowthChips", () => {
  it("on Fixed rates reads as one chip naming the rate now and what the glide path swings", () => {
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.getByText("Growth")).toBeTruthy();
    expect(screen.getByTestId("tip")).toHaveTextContent(
      "the glide path's mix sets only how much the Simulation's yearly returns swing",
    );
    expect(
      screen.getByText(
        "Fixed rates · 8.1% now · swings: Small (Fewer stocks mix)",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Glide path")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("from the glide path names the glide path, and says when no rate applies today", () => {
    setQuery("growthModel.get", {
      ...model,
      growth: "mix",
      rates: { ...model.rates, now: { table: "0.081", mix: null } },
    });
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    const text = "Fewer stocks glide path · no growth rate at your age";
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("on Fixed rates names each glide path by its swing size, and Custom by its mix", () => {
    const cases = [
      ["aggressive", "Large (More stocks mix)"],
      ["default", "Medium (Balanced mix)"],
      ["custom", "Custom mix"],
    ] as const;
    for (const [glidePath, name] of cases) {
      setQuery("growthModel.get", { ...model, glidePath });
      const { unmount } = render(
        <ProfileGrowthChips retirementProfileId={3} editable={false} />,
      );
      expect(
        screen.getByText(`Fixed rates · 8.1% now · swings: ${name}`),
      ).toBeTruthy();
      unmount();
    }
  });

  it("from the glide path keeps the glide path's own name", () => {
    setQuery("growthModel.get", {
      ...model,
      glidePath: "aggressive",
      growth: "mix",
      rates: { ...model.rates, now: { table: "0.081", mix: "0.08" } },
    });
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.getByText("More stocks glide path · 8.0% now")).toBeTruthy();
  });

  it("shows the growth model's notes", () => {
    setQuery("growthModel.get", { ...model, notes: ["A note to read."] });
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.getByRole("note")).toHaveTextContent("A note to read.");
  });

  it("names no set-aside mix", () => {
    render(<ProfileGrowthChips retirementProfileId={3} editable={false} />);
    expect(screen.queryByText(/saved mix/)).toBeNull();
  });
});

describe("ProfileGrowthChips while editing", () => {
  const edit = () =>
    render(<ProfileGrowthChips retirementProfileId={3} editable />);

  it("on Fixed rates offers the four glide paths by swing size and saves a pick to the profile, refreshing its readers", async () => {
    edit();
    const glide = screen.getByRole("combobox", { name: "Glide path" });
    expect(glide).toHaveValue("conservative");
    expect(
      Array.from(glide.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual([
      "Large (More stocks mix)",
      "Medium (Balanced mix)",
      "Small (Fewer stocks mix)",
      "Custom mix",
    ]);
    fireEvent.change(glide, { target: { value: "aggressive" } });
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

  it("holds the growth choice first, then the glide path as what Fixed rates swing", () => {
    edit();
    const growth = screen.getByRole("combobox", { name: "Growth" });
    const glide = screen.getByRole("combobox", { name: "Glide path" });
    expect(
      Array.from(growth.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual(["Fixed rates", "From your glide path"]);
    expect(screen.getByText("· 8.1% now")).toBeTruthy();
    expect(screen.getByText("· swings:")).toBeTruthy();
    expect(
      growth.compareDocumentPosition(glide) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.change(growth, { target: { value: "mix" } });
    expect(mutationCalls("growthModel.setGrowth")).toEqual([
      { retirementProfileId: 3, growth: "mix" },
    ]);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("from the glide path, puts the glide path picker before today's rate with no swings word", () => {
    setQuery("growthModel.get", {
      ...model,
      growth: "mix",
      rates: { ...model.rates, now: { table: "0.081", mix: "0.08" } },
    });
    edit();
    expect(screen.getByText("· 8.0% now")).toBeTruthy();
    expect(screen.queryByText("· swings:")).toBeNull();
    const glide = screen.getByRole("combobox", { name: "Glide path" });
    expect(
      Array.from(glide.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual(["More stocks", "Balanced", "Fewer stocks", "Custom"]);
    expect(
      glide.compareDocumentPosition(screen.getByText("· 8.0% now")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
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
    fireEvent.change(screen.getByRole("combobox", { name: "Growth" }), {
      target: { value: "mix" },
    });
    expect(reset).toHaveBeenCalled();
  });

  it("disables both pickers while a save is pending", () => {
    setMutationState("growthModel.setGrowth", { isPending: true });
    edit();
    expect(screen.getByRole("combobox", { name: "Glide path" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Growth" })).toBeDisabled();
  });
});
