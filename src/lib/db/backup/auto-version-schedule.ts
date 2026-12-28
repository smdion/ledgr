/**
 * The automatic-version schedule (`version_auto_schedule`, `version_auto_cron`) as stored and as it
 * runs, and whether an hourly check makes a version now.
 */
import { z } from "zod/v4";
import {
  latestCronTime,
  parseCronLine,
  timesADay,
  type CronLine,
} from "@/lib/utils/cron";
import { DEFAULT_AUTO_VERSION_SCHEDULE } from "@/lib/config/app-setting-defaults";

export const AUTO_VERSION_SCHEDULES = [
  "off",
  "daily",
  "weekly",
  "monthly",
  "custom",
] as const;
export type AutoVersionSchedule = (typeof AUTO_VERSION_SCHEDULES)[number];

/** The cron line a custom schedule starts with, and reads as when none is stored. */
export const DEFAULT_CRON_LINE = "0 2 * * *";

/** A cron line as a save takes it: one `parseCronLine` reads. */
export const cronLineInput = z
  .string()
  .max(100)
  .refine((line) => parseCronLine(line) !== null, {
    message:
      "Not a cron line Ledgr reads: five fields (minute hour day month weekday) of numbers, *, ranges, steps or lists.",
  });

const CHECKED_HOURLY =
  "Ledgr checks once an hour: a version comes up to an hour after its time, and at most one an hour.";
const KEPT_BY_COUNT =
  "Retention counts versions, not days: with several a day, the kept versions cover fewer days.";

/** The schedule as read: the stored one when known, and what runs. A schedule this version doesn't
 *  know, or a custom line it can't read, runs as Daily with a note; the stored values stay. */
export type AutoVersionScheduleReading = {
  schedule: AutoVersionSchedule;
  cronExpression: string;
  runs:
    | { kind: Exclude<AutoVersionSchedule, "custom"> }
    | { kind: "custom"; line: CronLine };
  notes: string[];
};

export function readAutoVersionSchedule(
  storedSchedule: unknown,
  storedCron: unknown,
): AutoVersionScheduleReading {
  const cronExpression =
    typeof storedCron === "string" ? storedCron : DEFAULT_CRON_LINE;
  const known = AUTO_VERSION_SCHEDULES.find((s) => s === storedSchedule);
  if (storedSchedule != null && known === undefined)
    return {
      schedule: DEFAULT_AUTO_VERSION_SCHEDULE,
      cronExpression,
      runs: { kind: DEFAULT_AUTO_VERSION_SCHEDULE },
      notes: [
        `The saved schedule "${String(storedSchedule)}" isn't one this version knows, so versions are made ${DEFAULT_AUTO_VERSION_SCHEDULE}. Pick a schedule to replace it.`,
      ],
    };
  const schedule = known ?? DEFAULT_AUTO_VERSION_SCHEDULE;
  if (schedule !== "custom")
    return { schedule, cronExpression, runs: { kind: schedule }, notes: [] };
  const line = parseCronLine(cronExpression);
  if (line)
    return {
      schedule,
      cronExpression,
      runs: { kind: "custom", line },
      notes: [CHECKED_HOURLY, ...(timesADay(line) > 1 ? [KEPT_BY_COUNT] : [])],
    };
  return {
    schedule,
    cronExpression,
    runs: { kind: DEFAULT_AUTO_VERSION_SCHEDULE },
    notes: [
      `The saved cron line "${cronExpression}" can't be read, so versions are made ${DEFAULT_AUTO_VERSION_SCHEDULE}. Save a valid line to use it.`,
    ],
  };
}

/** Whether a check at `now` makes a version, and its name. */
export type AutoVersionTurn =
  { due: false; reason: string } | { due: true; name: string };

const pad = (n: number) => String(n).padStart(2, "0");
/** A local day as YYYY-MM-DD: the day the household sees. */
const dayText = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * A set schedule makes one version a day, on its days. A custom line makes one for its latest time
 * since the last automatic version, so a time missed while the server was down is made up once.
 * `latest` is the newest automatic version.
 */
export function autoVersionTurn(
  runs: AutoVersionScheduleReading["runs"],
  now: Date,
  latest: { name: string; createdAt: Date } | null,
): AutoVersionTurn {
  if (runs.kind === "off")
    return { due: false, reason: "Auto-versioning is disabled" };
  if (runs.kind === "custom") {
    const time = latestCronTime(runs.line, now);
    if (!time) return { due: false, reason: "Custom: no time named yet" };
    if (latest && latest.createdAt >= time)
      return { due: false, reason: "Custom: already made for its last time" };
    // Named by when it is made: its data is now's, whatever time it is for.
    const name = `Auto ${dayText(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    return { due: true, name };
  }
  if (runs.kind === "weekly" && now.getDay() !== 0)
    return { due: false, reason: "Weekly: not Sunday" };
  if (runs.kind === "monthly" && now.getDate() !== 1)
    return { due: false, reason: "Monthly: not 1st of month" };
  const name = `Auto ${dayText(now)}`;
  if (latest?.name.startsWith(name))
    return { due: false, reason: "Auto version already exists for today" };
  return { due: true, name };
}
