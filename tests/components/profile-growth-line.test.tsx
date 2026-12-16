/** The Projection's read-only growth line. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "./trpc-mock";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const { ProfileGrowthLine } =
  await import("@/components/growth/profile-growth-line");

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
    shape: "step",
    now: { table: "0.081", mix: null },
    points: [],
  },
  notes: [],
  revision: "r",
};

const keptMix = {
  index: 0,
  source: "benchmarks" as const,
  readable: true,
  rows: [],
  preset: null,
  canUse: true,
  issue: "none" as const,
};

beforeEach(() => {
  resetTrpcMock();
  setQuery("growthModel.get", model);
  setQuery("growthModel.getSetAside", {
    setAside: [],
    notes: [],
    revision: "r1",
  });
});

describe("ProfileGrowthLine", () => {
  it("names the glide path, the growth choice and today's rate, with only an Edit link", () => {
    render(<ProfileGrowthLine retirementProfileId={3} />);
    expect(
      screen.getByText(
        /Glide path: Conservative · Growth: Fixed rates · 8.1% now/,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      "/profiles?tab=retirement#growth-and-glide-path",
    );
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("points a waiting set-aside mix at the retirement profile, with no action here", () => {
    setQuery("growthModel.getSetAside", {
      setAside: [keptMix],
      notes: [],
      revision: "r1",
    });
    render(<ProfileGrowthLine retirementProfileId={3} />);
    expect(
      screen.getByText(/A saved mix is waiting in your retirement profile/),
    ).toBeTruthy();
    expect(screen.queryByText(/Use it for/)).toBeNull();
    expect(screen.queryByText("Discard")).toBeNull();
  });
});
