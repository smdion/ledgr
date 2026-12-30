/**
 * The server's start waits for the household's time zone: Next serves no request until
 * `registerNodeHandlers` settles, so the first one already reads the household's day, and the
 * saved extra-paycheck net pay renewed in it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { firstRunState, loadHouseholdTimeZone, log, renew } = vi.hoisted(() => ({
  firstRunState: vi.fn<(db: unknown) => Promise<void>>(),
  loadHouseholdTimeZone: vi.fn<(db: unknown) => Promise<void>>(),
  log: vi.fn(),
  renew:
    vi.fn<(ctx: { db: unknown; scope: { asOf: Date } }) => Promise<void>>(),
}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/server/services/paycheck/net-pay-renewal", () => ({
  netPayInputChanged: renew,
}));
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

  it("renews the saved net pay once the zone is applied", async () => {
    renew.mockReset();
    loadHouseholdTimeZone.mockImplementation(async () => {
      expect(renew).not.toHaveBeenCalled();
    });
    await registerNodeHandlers();
    expect(renew).toHaveBeenCalledTimes(1);
    expect(renew).toHaveBeenCalledWith({
      db: {},
      scope: { asOf: expect.any(Date) },
    });
  });

  it("asks the renewal route once the year changes, again until it answers ok", async () => {
    process.env.TZ = "UTC";
    vi.stubEnv("CRON_SECRET", "s".repeat(32));
    vi.useFakeTimers({
      toFake: ["setTimeout", "setInterval", "Date"],
      now: new Date("2026-12-31T23:58:30Z"),
    });
    const answers = [false, true];
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
      const ok = url.endsWith("/net-pay-renewal") ? answers.shift()! : true;
      return {
        ok,
        status: ok ? 200 : 500,
        json: async () => ({ skipped: true }),
      };
    });
    vi.stubGlobal("fetch", fetch);
    loadHouseholdTimeZone.mockResolvedValue();
    await registerNodeHandlers();
    const asks = () =>
      fetch.mock.calls.filter(([url]) => url.endsWith("/net-pay-renewal"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asks()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(asks()).toHaveLength(2);
    expect(asks()[0]![1]).toEqual({
      headers: { "X-Cron-Secret": "s".repeat(32) },
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("leaves a demo-only server's data alone", async () => {
    renew.mockReset();
    vi.stubEnv("DEMO_ONLY", "true");
    await registerNodeHandlers();
    vi.unstubAllEnvs();
    expect(renew).not.toHaveBeenCalled();
  });

  it("asks whether an admin is needed, which logs the setup code, and starts when that read fails", async () => {
    firstRunState.mockReset().mockRejectedValue(new Error("no database"));
    await expect(registerNodeHandlers()).resolves.toBeUndefined();
    expect(firstRunState).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("warn", "setup_code_check_failed", {
      error: "Error: no database",
    });
  });

  it("still starts when the zone can't be loaded, and logs it", async () => {
    loadHouseholdTimeZone.mockRejectedValue(new Error("no database"));
    await expect(registerNodeHandlers()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("warn", "household_timezone_load_failed", {
      error: "Error: no database",
    });
  });
});
