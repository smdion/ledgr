/** The growth card's notes and set-aside mixes. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const { GrowthModelNotes } =
  await import("@/components/growth/growth-model-notes");

const props = {
  modelNotes: [],
  retirementProfileId: 4,
  profileName: "Early",
  onUsed: () => Promise.resolve(),
};

beforeEach(() => {
  resetTrpcMock();
  setQuery("growthModel.getSetAside", {
    setAside: [
      {
        index: 0,
        source: "benchmarks",
        readable: true,
        rows: [],
        preset: null,
        canUse: true,
        issue: "none",
      },
      {
        index: 1,
        source: "custom",
        readable: true,
        rows: [],
        preset: null,
        canUse: false,
        issue: "off_100",
      },
    ],
    notes: [{ index: 0, kind: "ratesFilled" }],
    revision: "r1",
  });
});

describe("GrowthModelNotes", () => {
  it("lets an admin use a set-aside mix for the profile, with the read's revision", () => {
    render(<GrowthModelNotes {...props} editable />);
    expect(
      screen.getByText(/target you set on Benchmarks is saved/),
    ).toBeTruthy();
    const [useFirst, useSecond] = screen.getAllByText("Use it for Early");
    expect(useSecond!.closest("button")).toBeDisabled();
    expect(screen.getByText(/doesn't add up to 100%/)).toBeTruthy();
    fireEvent.click(useFirst!);
    expect(mutationCalls("growthModel.useSetAside")).toEqual([
      { index: 0, expectedRevision: "r1", retirementProfileId: 4 },
    ]);
  });

  it("discards and dismisses by place and revision", () => {
    render(<GrowthModelNotes {...props} editable />);
    fireEvent.click(screen.getAllByText("Discard")[0]!);
    fireEvent.click(screen.getByText("Dismiss"));
    expect(mutationCalls("growthModel.discardSetAside")).toEqual([
      { index: 0, expectedRevision: "r1" },
    ]);
    expect(mutationCalls("growthModel.dismissNote")).toEqual([
      { index: 0, expectedRevision: "r1" },
    ]);
  });

  it("shows the notes to a viewer with no actions", () => {
    render(
      <GrowthModelNotes
        {...props}
        modelNotes={["A stored pick was unreadable."]}
        editable={false}
      />,
    );
    expect(screen.getByText("A stored pick was unreadable.")).toBeTruthy();
    expect(
      screen.getByText(/filled your empty growth rate table/),
    ).toBeTruthy();
    expect(screen.queryByText("Discard")).toBeNull();
  });
});
