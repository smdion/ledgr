import { describe, it, expect } from "vitest";
import { glidePathSeries } from "@/lib/pure/simulation/glide-path-chart";

describe("glide path chart data", () => {
  it("interpolates the mix by age and holds steady past the ends", () => {
    const series = glidePathSeries(
      [
        { age: 40, allocations: { 1: 0.8, 2: 0.2 } },
        { age: 50, allocations: { 1: 0.6, 2: 0.4 } },
      ],
      38,
      52,
    );
    const at = (age: number) => series.find((p) => p.age === age)!.shares;
    expect(at(38)).toEqual({ 1: 0.8, 2: 0.2 });
    expect(at(45)[1]).toBeCloseTo(0.7);
    expect(at(52)).toEqual({ 1: 0.6, 2: 0.4 });
    expect(glidePathSeries([], 25, 95)).toEqual([]);
  });
});
