import {
  evaluateMilestones,
  type MilestoneInput,
  type MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import { makeInput } from "../../../fixtures/milestones";

export function byId(results: MilestoneResult[], id: string): MilestoneResult {
  const r = results.find((x) => x.id === id);
  if (!r) throw new Error(`no result ${id}`);
  return r;
}
export const run = (overrides: Partial<MilestoneInput> = {}) =>
  evaluateMilestones(makeInput(overrides));
