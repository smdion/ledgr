/** The Profile settings band's read-only glide path and growth chips. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "./trpc-mock";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";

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
  it("shows the glide path and the growth choice with today's rate, each linking to the growth card", () => {
    render(<ProfileGrowthChips retirementProfileId={3} />);
    expect(screen.getByText("Glide path")).toBeTruthy();
    expect(screen.getByText("Growth")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Conservative" })).toHaveAttribute(
      "href",
      CARD,
    );
    expect(
      screen.getByRole("link", { name: "Fixed rates · 8.1% now" }),
    ).toHaveAttribute("href", CARD);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("says when the growth choice has no rate at today's age", () => {
    setQuery("growthModel.get", {
      ...model,
      growth: "mix",
      rates: { ...model.rates, now: { table: "0.081", mix: null } },
    });
    render(<ProfileGrowthChips retirementProfileId={3} />);
    expect(
      screen.getByRole("link", {
        name: "From your glide path · no growth rate at your age",
      }),
    ).toBeTruthy();
  });

  it("shows the growth model's notes", () => {
    setQuery("growthModel.get", { ...model, notes: ["A note to read."] });
    render(<ProfileGrowthChips retirementProfileId={3} />);
    expect(screen.getByRole("note")).toHaveTextContent("A note to read.");
  });

  it("names no set-aside mix", () => {
    render(<ProfileGrowthChips retirementProfileId={3} />);
    expect(screen.queryByText(/saved mix/)).toBeNull();
  });
});
