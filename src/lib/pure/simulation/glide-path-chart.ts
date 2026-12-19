/** The glide-path chart's data: the target mix by age, by the interpolation the targets use. */
import { interpolateAllocations } from "@/lib/pure/simulation/random";

export type GlidePathPoint = {
  age: number;
  allocations: Record<number, number>;
};

/** One row per age: each asset class's share, as a fraction. */
export function glidePathSeries(
  path: readonly GlidePathPoint[],
  fromAge: number,
  toAge: number,
): { age: number; shares: Record<number, number> }[] {
  if (path.length === 0 || toAge < fromAge) return [];
  const sorted = [...path].sort((a, b) => a.age - b.age);
  const out: { age: number; shares: Record<number, number> }[] = [];
  for (let age = fromAge; age <= toAge; age++)
    out.push({ age, shares: interpolateAllocations(sorted, age) });
  return out;
}
