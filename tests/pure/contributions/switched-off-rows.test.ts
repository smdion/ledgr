/** Which switched-off contributions still answer for their account's money. Invented rows only. */
import { describe, expect, it } from "vitest";
import { switchedOffRows } from "@/lib/pure/contributions/switched-off-rows";

const row = (
  id: number,
  over: Partial<Parameters<typeof switchedOffRows>[0][number]> = {},
) => ({
  id,
  jobId: 1 as number | null,
  personId: null as number | null,
  ownership: "individual" as const,
  performanceAccountId: 10 as number | null,
  ...over,
});
const jobs = [
  { id: 1, personId: 7, startDate: "2020-01-01", endDate: null },
  { id: 2, personId: 8, startDate: "2020-01-01", endDate: "2025-11-28" },
].map((job) => ({ ...job, isSpeculative: false }));
const paidBy = (rows: ReturnType<typeof row>[], on: number[] = []) =>
  switchedOffRows(rows, new Set(on), jobs, 2026).map((r) => [r.id, r.paidBy]);

describe("switchedOffRows", () => {
  it("is each one off into an account nothing on pays into, with whose it was", () => {
    expect(paidBy([row(1), row(2, { jobId: null, personId: 9 })])).toEqual([
      [1, 7],
      [2, 9],
    ]);
  });

  it("is none where a contribution that is on takes the account's money", () => {
    expect(paidBy([row(1), row(2)], [2])).toEqual([]);
  });

  it("leaves out an untracked one, a job ended last year and a joint one", () => {
    const joint = { jobId: null, ownership: "joint" as const };
    expect(
      paidBy([
        row(1, { performanceAccountId: null }),
        row(2, { jobId: 2 }),
        row(3, joint),
      ]),
    ).toEqual([]);
  });
});
