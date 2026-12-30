/** The plan that came due since an account's money was last known. Invented figures only. */
import { describe, expect, it } from "vitest";
import {
  plannedSince,
  type YearPart,
} from "@/lib/pure/investments/planned-since";

const TODAY = "2026-12-04";
const SEP_30 = "2026-09-30";
const bothSides = (share: number) => ({
  contributions: share,
  employerMatch: share,
});
/** A part whose year is $12,000, with `remaining` and `planned` of it in dollars. */
const part = (
  startsOn: string | null,
  remaining: number,
  planned: number,
): YearPart => ({
  contribId: 1,
  performanceAccountId: 7,
  accountType: "401k",
  personId: 1,
  onceAYear: false,
  hasMatch: true,
  startsOn,
  yearly: { contributions: 12_000, employerMatch: 2_400 },
  remaining: bothSides(remaining / 12_000),
  planned: bothSides(planned / 12_000),
});
const money = (then: YearPart[], now: YearPart[], day = SEP_30) =>
  plannedSince(then, now, day, TODAY);
const since = (...args: Parameters<typeof money>) =>
  money(...args).contributions;

describe("plannedSince", () => {
  it("is what was still to come then, less what still is, the match apart", () => {
    const then = [part("2020-01-01", 1_000, 4_000)];
    expect(money(then, [part("2020-01-01", 300, 4_000)])).toEqual({
      contributions: 700,
      employerMatch: 140,
    });
  });

  it("takes the employer's money on its own share", () => {
    // $288 from each of 27 checks, kept as $7,488 on 26, and a flat $950 over the 27. Five are
    // paid since Jan 1: 5 x 288 = 1,440.00, and 950 x 5/27 = 175.93.
    const flat = (left: number): YearPart => ({
      ...part("2020-01-01", 0, 0),
      yearly: { contributions: 7_488, employerMatch: 950 },
      remaining: { contributions: left / 26, employerMatch: left / 27 },
      planned: { contributions: 27 / 26, employerMatch: 1 },
    });
    expect(money([flat(27)], [flat(22)], "2025-12-31")).toEqual({
      contributions: 1_440,
      employerMatch: 175.93,
    });
  });

  it("counts a contribution no job pays by the same difference", () => {
    const now = [part(null, 300, 3_600)];
    expect(since([part(null, 900, 3_600)], now)).toBe(600);
  });

  it("counts a job started since from its first day, whatever its row read then", () => {
    const now = [part("2026-10-19", 500, 1_200)];
    // A monthly row ran the whole year on a day its job wasn't held.
    expect(since([part("2026-10-19", 1_800, 7_200)], now)).toBe(700);
    // A person's own row from each check had no job to pay it.
    expect(since([part(null, 0, 0)], now)).toBe(700);
    expect(since([], now)).toBe(700);
  });

  it("adds the earlier job's part to the new job's on a person's own row", () => {
    const then = [part("2020-01-01", 100, 6_000)];
    expect(since(then, [part("2026-10-19", 500, 1_200)])).toBe(800);
  });

  it("counts an ended job's part up to its end", () => {
    expect(since([part("2020-01-01", 400, 3_000)], [])).toBe(400);
  });

  it("adds nothing for a job that starts after today", () => {
    const row = (remaining: number) => part("2026-12-14", remaining, 6_000);
    expect(since([row(1_500)], [row(500)])).toBe(0);
  });

  it("counts all since Jan 1 when the money was last known last year", () => {
    // $200 of this year's plan was paid on Jan 1, so 5,800 of 6,000 was still to come.
    const then = [part("2020-01-01", 5_800, 6_000)];
    const now = [part("2020-01-01", 1_000, 6_000)];
    expect(since(then, now, "2025-12-31")).toBe(5_000);
  });

  it("is $0 once the money is known through today, and never below $0", () => {
    const then = [part("2020-01-01", 1_000, 4_000)];
    expect(since(then, [part("2020-01-01", 300, 4_000)], TODAY)).toBe(0);
    expect(since([part(null, 100, 1_200)], [part(null, 300, 3_600)])).toBe(0);
  });
});
