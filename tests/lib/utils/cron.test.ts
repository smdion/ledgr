import { describe, it, expect, afterEach } from "vitest";
import { latestCronTime, parseCronLine } from "@/lib/utils/cron";

/** A local time, as the server's clock reads it. */
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min);

describe("parseCronLine", () => {
  it.each([
    "0 2 * * *",
    "*/15 * * * *",
    "0 3 * * 1",
    "30 4 1,15 * *",
    "0 0-23/6 * * 1-5",
    "0 2 * * 7",
    " 5  1 * 12 0 ",
  ])("reads %s", (line) => {
    expect(parseCronLine(line)).not.toBeNull();
  });

  it.each([
    "",
    "0 2 * *",
    "0 2 * * * *",
    "60 2 * * *",
    "0 24 * * *",
    "0 2 0 * *",
    "0 2 * 13 *",
    "0 2 * * 8",
    "0 2 * * MON",
    "*/0 * * * *",
    "5-1 * * * *",
    "0 2 * * 1/2/3",
    "@daily",
    "0 0 30 2 *",
    "0 0 31 4,6,9,11 *",
  ])("refuses %j", (line) => {
    expect(parseCronLine(line)).toBeNull();
  });

  it("reads a weekday of 7 as Sunday", () => {
    expect([...parseCronLine("0 2 * * 7")!.daysOfWeek]).toEqual([0]);
  });
});

describe("latestCronTime", () => {
  const latest = (line: string, now: Date) =>
    latestCronTime(parseCronLine(line)!, now);

  it("is today's time once it has passed, else yesterday's", () => {
    expect(latest("0 2 * * *", at(2026, 12, 23, 3, 10))).toEqual(
      at(2026, 12, 23, 2, 0),
    );
    expect(latest("0 2 * * *", at(2026, 12, 23, 1, 59))).toEqual(
      at(2026, 12, 22, 2, 0),
    );
  });

  it("counts the minute it names as passed at that minute", () => {
    expect(latest("30 4 * * *", at(2026, 12, 23, 4, 30))).toEqual(
      at(2026, 12, 23, 4, 30),
    );
  });

  it("finds the last named weekday (2026-12-23 is a Wednesday)", () => {
    expect(latest("0 3 * * 1", at(2026, 12, 23, 12))).toEqual(
      at(2026, 12, 21, 3, 0),
    );
  });

  it("matches either day when both day fields are restricted", () => {
    // The 1st, or any Friday: Friday 2026-12-18 comes after Dec 1.
    expect(latest("0 0 1 * 5", at(2026, 12, 23, 12))).toEqual(
      at(2026, 12, 18, 0, 0),
    );
  });

  it("steps through the hours", () => {
    expect(latest("0 */6 * * *", at(2026, 12, 23, 17, 5))).toEqual(
      at(2026, 12, 23, 12, 0),
    );
  });

  it("finds a Feb 29 years back", () => {
    expect(latest("0 0 29 2 *", at(2026, 12, 23))).toEqual(at(2024, 2, 29));
  });

  it("reads a day field starting with * as unrestricted, as Vixie cron does", () => {
    // Odd days AND Mondays: Monday 2026-12-21 is odd, Dec 23 (Wednesday) isn't Monday.
    expect(latest("0 0 */2 * 1", at(2026, 12, 23, 12))).toEqual(
      at(2026, 12, 21),
    );
  });

  describe("across a daylight-saving jump", () => {
    const zone = process.env.TZ;
    afterEach(() => {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    });

    it("skips a time the clock jumps over", () => {
      process.env.TZ = "America/New_York";
      // 2026-03-08 has no 02:30: the clock goes from 02:00 to 03:00.
      expect(latest("30 2 * * *", at(2026, 3, 8, 3, 10))).toEqual(
        at(2026, 3, 7, 2, 30),
      );
    });
  });
});
