/**
 * The server's start waits for the household's time zone: Next serves no request until
 * `registerNodeHandlers` settles, so the first one already reads the household's day.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { convertSavedVersions, firstRunState, loadHouseholdTimeZone, log } =
  vi.hoisted(() => ({
    convertSavedVersions: vi.fn<(db: unknown) => Promise<void>>(),
    firstRunState: vi.fn<(db: unknown) => Promise<void>>(),
    loadHouseholdTimeZone: vi.fn<(db: unknown) => Promise<void>>(),
    log: vi.fn(),
  }));
vi.mock("@/lib/db/backup/saved-version-conversion", () => ({
  convertSavedVersions,
}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/logger", () => ({ log }));
vi.mock("@/server/data/household-timezone", () => ({ loadHouseholdTimeZone }));
vi.mock("@/server/data/first-run", () => ({ firstRunState }));
vi.mock("@/lib/perf/event-loop-lag", () => ({ startEventLoopLagLog: vi.fn() }));

import { registerNodeHandlers } from "@/instrumentation.node";

const savedTz = process.env.TZ;

describe("server start and the household's time zone", () => {
  beforeEach(() => {
    // The scheduled jobs' timers never fire, and no handler outlives the test.
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    vi.spyOn(process, "on").mockReturnValue(process);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    process.env.TZ = savedTz;
  });

  it.each([
    ["Pacific/Auckland", "2026-12-31T11:30:00Z", 2027], // 00:30 on Jan 1, UTC+13
    ["Pacific/Honolulu", "2027-01-01T09:30:00Z", 2026], // 23:30 on Dec 31, UTC-10
  ])("is ready only once %s is applied", async (zone, instant, year) => {
    process.env.TZ = "UTC";
    loadHouseholdTimeZone.mockImplementation(async () => {
      // The setting's read takes a while.
      for (let i = 0; i < 20; i++) await Promise.resolve();
      process.env.TZ = zone;
    });
    await registerNodeHandlers();
    expect(new Date(instant).getFullYear()).toBe(year);
  });

  it("asks whether an admin is needed, which logs the setup code, and starts when that read fails", async () => {
    firstRunState.mockReset().mockRejectedValue(new Error("no database"));
    await expect(registerNodeHandlers()).resolves.toBeUndefined();
    expect(firstRunState).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("warn", "setup_code_check_failed", {
      error: "Error: no database",
    });
  });

  it("waits for the older saved versions' conversion, and starts when it fails, and logs it", async () => {
    let converted = false;
    convertSavedVersions.mockReset().mockImplementationOnce(async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
      converted = true;
    });
    await registerNodeHandlers();
    expect(converted).toBe(true);
    convertSavedVersions.mockRejectedValueOnce(new Error("no journal"));
    await expect(registerNodeHandlers()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(
      "warn",
      "saved_version_conversion_failed",
      { error: "Error: no journal" },
    );
  });

  it("still starts when the zone can't be loaded, and logs it", async () => {
    loadHouseholdTimeZone.mockRejectedValue(new Error("no database"));
    await expect(registerNodeHandlers()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("warn", "household_timezone_load_failed", {
      error: "Error: no database",
    });
  });
});
