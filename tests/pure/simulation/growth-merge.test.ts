import { describe, expect, it } from "vitest";
import {
  customSetAside,
  mergeView,
  readMerge,
  replacedAt,
  setAsideEntries,
  setAsideIssue,
} from "@/lib/pure/simulation/growth-merge";

const mix = [{ age: 40, allocations: { "1": 0.6, "2": 0.4 } }];
const stored = {
  setAside: [
    { source: "benchmarks", readable: true, rows: mix },
    { source: "a-newer-source", rows: mix },
    { source: "benchmarks", readable: false, rows: null, stored: "garbled" },
    { source: "preset", readable: true, rows: null, preset: "aggressive" },
  ],
  notes: [{ kind: "centrePreset" }, 7, { kind: "unknownPreset", value: "x" }],
  later: "kept",
};
const active = new Set([1, 2]);
const systemKeys = ["aggressive", "default", "conservative"];

describe("the growth model merge setting", () => {
  it("reads the two lists leniently and keeps anything else", () => {
    expect(readMerge(null)).toEqual({ setAside: [], notes: [] });
    expect(readMerge({ setAside: "no" })).toEqual({ setAside: [], notes: [] });
    expect(readMerge(stored)).toMatchObject({ later: "kept" });
  });

  it("lists each entry it can read at its stored place, with whether it can be used", () => {
    const view = mergeView(readMerge(stored), active, systemKeys);
    expect(view.setAside).toEqual([
      {
        index: 0,
        source: "benchmarks",
        readable: true,
        rows: [
          {
            age: 40,
            allocations: [
              { assetClassId: 1, share: 0.6 },
              { assetClassId: 2, share: 0.4 },
            ],
          },
        ],
        preset: null,
        canUse: true,
        issue: "none",
      },
      {
        index: 2,
        source: "benchmarks",
        readable: false,
        rows: null,
        preset: null,
        canUse: false,
        issue: "no_rows",
      },
      {
        index: 3,
        source: "preset",
        readable: true,
        rows: null,
        preset: "aggressive",
        canUse: true,
        issue: "none",
      },
    ]);
    expect(view.notes).toEqual([
      { index: 0, kind: "centrePreset" },
      { index: 2, kind: "unknownPreset", value: "x" },
    ]);
  });

  it("says why an entry can't be used", () => {
    const [entry] = setAsideEntries(readMerge(stored));
    expect(setAsideIssue(entry!, active, systemKeys)).toBe("none");
    expect(setAsideIssue(entry!, new Set([1]), systemKeys)).toBe("gone_class");
    const off = readMerge({
      setAside: [
        {
          source: "benchmarks",
          rows: [{ age: 40, allocations: { "1": 0.997 } }],
        },
        { source: "preset", rows: null, preset: "a-newer-preset" },
        {
          source: "custom",
          rows: [
            { age: 40, allocations: { "1": 1 } },
            { age: 40, allocations: { "2": 1 } },
          ],
        },
      ],
    });
    expect(
      setAsideEntries(off).map((e) => setAsideIssue(e, active, systemKeys)),
    ).toEqual(["off_100", "no_rows", "no_rows"]);
  });

  it("replaces or takes out one item, keeping every other place", () => {
    expect(replacedAt(["a", "b", "c"], 1)).toEqual(["a", "c"]);
    expect(replacedAt(["a", "b", "c"], 1, "z")).toEqual(["a", "z", "c"]);
    expect(customSetAside(mix)).toEqual({
      source: "custom",
      readable: true,
      rows: mix,
    });
  });
});
