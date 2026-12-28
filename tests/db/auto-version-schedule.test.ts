import { describe, it, expect } from "vitest";
import {
  autoVersionTurn,
  readAutoVersionSchedule,
} from "@/lib/db/backup/auto-version-schedule";

/** A local time, as the server's clock reads it. 2026-12-23 is a Wednesday. */
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min);

describe("readAutoVersionSchedule", () => {
  it("reads nothing stored as Daily, at the default line", () => {
    expect(readAutoVersionSchedule(undefined, undefined)).toEqual({
      schedule: "daily",
      cronExpression: "0 2 * * *",
      runs: { kind: "daily" },
      notes: [],
    });
  });

  it("runs a custom schedule on its line, and says it is checked hourly", () => {
    const read = readAutoVersionSchedule("custom", "0 3 * * 1");
    expect(read.schedule).toBe("custom");
    expect(read.runs.kind).toBe("custom");
    expect(read.notes).toEqual([
      "Ledgr checks once an hour: a version comes up to an hour after its time, and at most one an hour.",
    ]);
  });

  it("says retention counts versions when a line names several times a day", () => {
    const read = readAutoVersionSchedule("custom", "*/15 * * * *");
    expect(read.notes[1]).toMatch(/^Retention counts versions, not days/);
  });

  it("runs a line naming no day that comes (Feb 30) as Daily, with a note", () => {
    const read = readAutoVersionSchedule("custom", "0 0 30 2 *");
    expect(read.runs).toEqual({ kind: "daily" });
    expect(read.notes[0]).toMatch(/can't be read/);
  });

  it("runs a custom line it can't read as Daily, with a note, and keeps the line", () => {
    const read = readAutoVersionSchedule("custom", "every night");
    expect(read.schedule).toBe("custom");
    expect(read.cronExpression).toBe("every night");
    expect(read.runs).toEqual({ kind: "daily" });
    expect(read.notes).toEqual([
      'The saved cron line "every night" can\'t be read, so versions are made daily. Save a valid line to use it.',
    ]);
  });

  it("runs a schedule this version doesn't know as Daily, with a note", () => {
    const read = readAutoVersionSchedule("hourly", null);
    expect(read.runs).toEqual({ kind: "daily" });
    expect(read.notes[0]).toMatch(/"hourly" isn't one this version knows/);
  });
});

describe("autoVersionTurn", () => {
  const runsOf = (schedule: string, cron?: string) =>
    readAutoVersionSchedule(schedule, cron).runs;
  const made = (name: string, createdAt: Date) => ({ name, createdAt });

  it("makes one Daily version a day", () => {
    const now = at(2026, 12, 23, 9);
    expect(autoVersionTurn(runsOf("daily"), now, null)).toEqual({
      due: true,
      name: "Auto 2026-12-23",
    });
    expect(
      autoVersionTurn(
        runsOf("daily"),
        now,
        made("Auto 2026-12-23", at(2026, 12, 23, 1)),
      ).due,
    ).toBe(false);
  });

  it("makes Weekly on Sundays and Monthly on the 1st only", () => {
    expect(autoVersionTurn(runsOf("weekly"), at(2026, 12, 23), null).due).toBe(
      false,
    );
    expect(autoVersionTurn(runsOf("weekly"), at(2026, 12, 27), null).due).toBe(
      true,
    );
    expect(autoVersionTurn(runsOf("monthly"), at(2026, 12, 23), null).due).toBe(
      false,
    );
    expect(autoVersionTurn(runsOf("monthly"), at(2027, 1, 1), null).due).toBe(
      true,
    );
  });

  it("makes none when off", () => {
    expect(autoVersionTurn(runsOf("off"), at(2026, 12, 23), null).due).toBe(
      false,
    );
  });

  it("makes a custom version only on the line's days, not as Daily does", () => {
    // Mondays at 03:00; Wednesday's checks make nothing once Monday's is made.
    const monday = runsOf("custom", "0 3 * * 1");
    const mondays = made("Auto 2026-12-21 03:00", at(2026, 12, 21, 3, 20));
    expect(autoVersionTurn(monday, at(2026, 12, 23, 9), mondays).due).toBe(
      false,
    );
    expect(autoVersionTurn(monday, at(2026, 12, 28, 3, 40), mondays)).toEqual({
      due: true,
      name: "Auto 2026-12-28 03:40",
    });
  });

  it("makes up a custom time missed while the server was down, once, named by when it is made", () => {
    const nightly = runsOf("custom", "0 2 * * *");
    const old = made("Auto 2026-12-20 02:30", at(2026, 12, 20, 2, 30));
    const turn = autoVersionTurn(nightly, at(2026, 12, 23, 9), old);
    expect(turn).toEqual({ due: true, name: "Auto 2026-12-23 09:00" });
    const after = made("Auto 2026-12-23 09:00", at(2026, 12, 23, 9));
    expect(autoVersionTurn(nightly, at(2026, 12, 23, 10), after).due).toBe(
      false,
    );
  });

  it("makes several a day when the line names several times", () => {
    const sixHourly = runsOf("custom", "0 */6 * * *");
    const morning = made("Auto 2026-12-23 06:30", at(2026, 12, 23, 6, 30));
    expect(
      autoVersionTurn(sixHourly, at(2026, 12, 23, 12, 30), morning),
    ).toEqual({ due: true, name: "Auto 2026-12-23 12:30" });
  });

  it("runs an unreadable custom line as Daily", () => {
    expect(
      autoVersionTurn(runsOf("custom", "nope"), at(2026, 12, 23, 9), null),
    ).toEqual({ due: true, name: "Auto 2026-12-23" });
  });
});
