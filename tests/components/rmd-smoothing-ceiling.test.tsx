/** RMD smoothing's ceiling list: none saved reads and saves as the Bracket Ceiling. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RmdHandlingSection } from "@/components/retirement/sections/rmd-handling";
import { ceilingTip } from "@/lib/config/display-labels/bracket-ceiling";
import type { Settings } from "@/components/retirement/sections/types";
import { makeSettings } from "./fixtures/retirement-settings";
import { setQuery } from "./trpc-mock";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

beforeEach(() => setQuery("performance.performanceAccounts.list", []));

function show(overrides: Partial<Settings>) {
  const mutate = vi.fn();
  render(
    <RmdHandlingSection
      settings={makeSettings({
        rothBracketTarget: "0.22",
        rmdSmoothingEnabled: true,
        ...overrides,
      })}
      upsertSettings={{ mutate }}
      isEditable
    />,
  );
  return mutate;
}
const list = () =>
  screen.getByLabelText("RMD smoothing bracket ceiling") as HTMLSelectElement;
const shown = () => list().options[list().selectedIndex]!.textContent;

describe("the Bracket Ceiling's note on Roth conversions", () => {
  it.each([
    ["no conversion rate", null, true, null, /Also governs Roth conversions/],
    ["a rate, smoothing follows", "0.1", true, null, /raise them up to this/],
    ["a rate, smoothing's own ceiling", "0.1", true, "0.24", /not this/],
    ["a rate, smoothing off", "0.1", false, null, /not this/],
  ])("%s", (_case, rate, on, ceiling, words) => {
    expect(
      ceilingTip({
        rothConversionTarget: rate,
        rmdSmoothingEnabled: on,
        rmdSmoothingMaxBracketTarget: ceiling,
      }),
    ).toMatch(words);
  });
});

describe("RMD smoothing's ceiling", () => {
  it("none saved: shows the Bracket Ceiling it follows, above the five rates", () => {
    show({ rmdSmoothingMaxBracketTarget: null });
    expect(shown()).toBe("Same as Bracket Ceiling (22%)");
    expect([...list().options].slice(1).map((o) => o.textContent)).toEqual([
      "Up to 10%",
      "Up to 12%",
      "Up to 22%",
      "Up to 24%",
      "Up to 32%",
    ]);
  });

  it("a saved rate shows as itself, one outside the list too", () => {
    show({ rmdSmoothingMaxBracketTarget: "0.350000" });
    expect(shown()).toBe("Up to 35%");
  });

  it("picking the Bracket Ceiling saves no rate; picking a rate saves it", () => {
    const mutate = show({ rmdSmoothingMaxBracketTarget: "0.24" });
    fireEvent.change(list(), { target: { value: "" } });
    fireEvent.change(list(), { target: { value: "0.32" } });
    expect(
      mutate.mock.calls.map(([patch]) => patch.rmdSmoothingMaxBracketTarget),
    ).toEqual([null, "0.32"]);
  });

  it("switching smoothing on saves no rate", () => {
    const mutate = show({
      rmdSmoothingEnabled: false,
      rmdSmoothingMaxBracketTarget: null,
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Off" }).at(-1)!);
    expect(mutate).toHaveBeenCalledTimes(1);
    const patch = mutate.mock.calls[0]![0];
    expect(patch.rmdSmoothingEnabled).toBe(true);
    expect(patch).not.toHaveProperty("rmdSmoothingMaxBracketTarget");
  });
});
