/**
 * Node.js-only instrumentation handlers.
 *
 * Dynamically imported by instrumentation.ts so that Turbopack does not
 * bundle process.on / process.exit into the Edge Runtime chunk.
 */

import { log } from "@/lib/logger";
import { reportError } from "@/lib/error-reporting";
import { startEventLoopLagLog } from "@/lib/perf/event-loop-lag";
import {
  recordJobResult,
  type JobOutcome,
} from "@/server/services/scheduled-job-results";

let versionInterval: ReturnType<typeof setInterval> | undefined;
let simplefinInterval: ReturnType<typeof setInterval> | undefined;
let secInterval: ReturnType<typeof setInterval> | undefined;
let taxDataInterval: ReturnType<typeof setInterval> | undefined;
let marketCloseInterval: ReturnType<typeof setInterval> | undefined;
let netPayInterval: ReturnType<typeof setInterval> | undefined;
/** The household's year the saved net pay was last renewed in. */
let netPayYear: number | undefined;

/** Settles once server date math runs in the household's zone and the saved net pay is renewed:
 *  Next serves no request before. A zone that can't be loaded is logged; the server starts in the
 *  container's. */
export async function registerNodeHandlers(): Promise<void> {
  startBackgroundWork();
  try {
    const [{ db }, tz] = await Promise.all([
      import("@/lib/db"),
      import("@/server/data/household-timezone"),
    ]);
    await tz.loadHouseholdTimeZone(db);
  } catch (err) {
    log("warn", "household_timezone_load_failed", { error: String(err) });
  }
  await logSetupCodeIfNeeded();
  await startNetPayRenewal();
}

/** An install with no admin finds its setup code in the log from the start: firstRunState logs
 *  it. After a failed read here, opening /login does. */
async function logSetupCodeIfNeeded() {
  try {
    const [{ db }, { firstRunState }] = await Promise.all([
      import("@/lib/db"),
      import("@/server/data/first-run"),
    ]);
    await firstRunState(db);
  } catch (err) {
    log("warn", "setup_code_check_failed", { error: String(err) });
  }
}

/** Renews the saved extra-paycheck net pay before the first request, then through its route
 *  each time the household's year changes. A demo-only server's data is left as seeded. */
async function startNetPayRenewal() {
  if (process.env.DEMO_ONLY === "true") return;
  const now = new Date();
  netPayYear = now.getFullYear();
  try {
    const [{ db }, { netPayInputChanged }] = await Promise.all([
      import("@/lib/db"),
      import("@/server/services/paycheck/net-pay-renewal"),
    ]);
    // A release's tax tables are installed before start: no request or job runs yet.
    await netPayInputChanged({ db, scope: { asOf: now } });
  } catch (err) {
    log("warn", "net_pay_renewal_start_failed", { error: String(err) });
  }
  netPayInterval = setInterval(runNetPayNewYearCheck, 60_000);
}

/** The routes run in another module instance than this one, so the year's renewal goes through
 *  its route, as the other jobs do. A failed ask is asked again at the next tick. */
async function runNetPayNewYearCheck() {
  const now = new Date();
  const cronSecret = process.env.CRON_SECRET;
  if (now.getFullYear() === netPayYear || !cronSecret) return;
  try {
    const res = await fetch(`${getBaseUrl()}/api/paycheck/net-pay-renewal`, {
      headers: { "X-Cron-Secret": cronSecret },
    });
    if (res.ok) netPayYear = now.getFullYear();
    else log("warn", "net_pay_renewal_unexpected", { status: res.status });
  } catch (err) {
    log("error", "net_pay_renewal_failed", { error: String(err) });
  }
}

function startBackgroundWork() {
  startEventLoopLagLog();

  process.on("unhandledRejection", (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    reportError(err, { context: "unhandled_rejection" });
  });
  process.on("uncaughtException", (err) => {
    reportError(err, { context: "uncaught_exception" });
    process.exit(1);
  });

  process.on("SIGTERM", () => {
    log("info", "sigterm_received", { message: "Shutting down gracefully" });
    if (versionInterval) clearInterval(versionInterval);
    if (simplefinInterval) clearInterval(simplefinInterval);
    if (secInterval) clearInterval(secInterval);
    if (taxDataInterval) clearInterval(taxDataInterval);
    if (marketCloseInterval) clearInterval(marketCloseInterval);
    if (netPayInterval) clearInterval(netPayInterval);
    process.exit(0);
  });

  // Delay to let the server fully initialize before self-fetching
  setTimeout(() => {
    runAutoVersionCheck();
    // Check every hour; the route decides whether the schedule is due.
    versionInterval = setInterval(runAutoVersionCheck, 60 * 60 * 1000);
  }, 30_000);

  // SimpleFIN asks clients not to poll on the hour: a random 0-55 min startup
  // jitter spreads the daily sync (hasSyncedToday skips repeats).
  const simplefinJitterMs = Math.floor(Math.random() * 55 * 60 * 1000);
  setTimeout(() => {
    runSimplefinDailyCheck();
    simplefinInterval = setInterval(runSimplefinDailyCheck, 60 * 60 * 1000);
  }, 30_000 + simplefinJitterMs);

  // SEC fund facts: hourly check, runs once a week (persisted last-run
  // marker, so restarts don't re-run it). Its own timer and error handling,
  // independent of the SimpleFIN sync.
  const secJitterMs = Math.floor(Math.random() * 55 * 60 * 1000);
  setTimeout(() => {
    runSecWeeklyCheck();
    secInterval = setInterval(runSecWeeklyCheck, 60 * 60 * 1000);
  }, 60_000 + secJitterMs);

  // Community tax-data updates: hourly check, runs once a week when an
  // admin turned it on (persisted last check). Same pattern as SEC.
  const taxDataJitterMs = Math.floor(Math.random() * 55 * 60 * 1000);
  setTimeout(() => {
    runTaxDataWeeklyCheck();
    taxDataInterval = setInterval(runTaxDataWeeklyCheck, 60 * 60 * 1000);
  }, 90_000 + taxDataJitterMs);

  // Market prices: pages read only stored closes, so the missing ones are asked for here
  // every half hour.
  setTimeout(() => {
    runMarketCloseRefresh();
    marketCloseInterval = setInterval(runMarketCloseRefresh, 30 * 60 * 1000);
  }, 120_000);
}

async function runMarketCloseRefresh() {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || process.env.DEMO_ONLY === "true") return;
    const res = await fetch(`${getBaseUrl()}/api/market-closes/refresh`, {
      headers: { "X-Cron-Secret": cronSecret },
    });
    if (!res.ok)
      log("warn", "market_close_refresh_unexpected", { status: res.status });
  } catch (err) {
    log("error", "market_close_refresh_failed", { error: String(err) });
  }
}

function getBaseUrl(): string {
  const port = process.env.PORT ?? "3000";
  return `http://localhost:${port}`;
}

/** A run whose request threw: the server didn't answer, or not with JSON.
 *  The error itself goes to the log, never into the result. */
const FAILED_REQUEST: JobOutcome = { ok: false, message: "Request failed" };

/** A run the route answered with neither ok nor skipped. */
function unexpectedResponse(status: number): JobOutcome {
  return { ok: false, message: `Unexpected response (HTTP ${status})` };
}

async function runAutoVersionCheck() {
  const startedAt = new Date();
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      log("warn", "auto_version_skipped", { reason: "CRON_SECRET not set" });
      return;
    }

    const res = await fetch(`${getBaseUrl()}/api/versions/daily`, {
      headers: { "X-Cron-Secret": cronSecret },
    });
    const body = await res.json();

    if (body.ok) {
      log("info", "auto_version_created", { version: body.version });
      recordJobResult("version_snapshot", startedAt, {
        ok: true,
        message: "Version snapshot saved",
      });
    } else if (body.skipped) {
      // Normal — already created today or schedule doesn't match
    } else {
      log("warn", "auto_version_unexpected", { body });
      recordJobResult(
        "version_snapshot",
        startedAt,
        unexpectedResponse(res.status),
      );
    }
  } catch (err) {
    if (err instanceof Error) {
      reportError(err, { context: "auto_version_check" });
    } else {
      log("error", "auto_version_failed", { error: String(err) });
    }
    recordJobResult("version_snapshot", startedAt, FAILED_REQUEST);
  }
}

async function runSimplefinDailyCheck() {
  const startedAt = new Date();
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      log("warn", "simplefin_daily_skipped", {
        reason: "CRON_SECRET not set",
      });
      return;
    }

    const res = await fetch(`${getBaseUrl()}/api/simplefin/daily`, {
      headers: { "X-Cron-Secret": cronSecret },
    });
    const body = await res.json();

    if (body.ok) {
      log("info", "simplefin_daily_synced", {
        accountCount: body.accountCount,
      });
      recordJobResult("simplefin_sync", startedAt, {
        ok: true,
        message: "SimpleFIN synced",
      });
    } else if (body.skipped) {
      // Normal — no connection configured, or already synced today
    } else {
      log("warn", "simplefin_daily_unexpected", { body });
      recordJobResult(
        "simplefin_sync",
        startedAt,
        unexpectedResponse(res.status),
      );
    }
  } catch (err) {
    if (err instanceof Error) {
      reportError(err, { context: "simplefin_daily_check" });
    } else {
      log("error", "simplefin_daily_failed", { error: String(err) });
    }
    recordJobResult("simplefin_sync", startedAt, FAILED_REQUEST);
  }
}

async function runSecWeeklyCheck() {
  const startedAt = new Date();
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) return;
    const res = await fetch(`${getBaseUrl()}/api/sec/weekly`, {
      headers: { "X-Cron-Secret": cronSecret },
    });
    const body = await res.json();
    if (body.ok) {
      log("info", "sec_weekly_refreshed", {
        checked: body.checked,
        updated: body.updated,
        stoppedBySec: body.stoppedBySec,
      });
      recordJobResult("sec_refresh", startedAt, {
        ok: true,
        message: "SEC fund facts refreshed",
      });
    } else if (!body.skipped) {
      log("warn", "sec_weekly_unexpected", { status: res.status });
      recordJobResult("sec_refresh", startedAt, unexpectedResponse(res.status));
    }
  } catch (err) {
    if (err instanceof Error) reportError(err, { context: "sec_weekly_check" });
    else log("error", "sec_weekly_failed", { error: String(err) });
    recordJobResult("sec_refresh", startedAt, FAILED_REQUEST);
  }
}

async function runTaxDataWeeklyCheck() {
  const startedAt = new Date();
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) return;
    const res = await fetch(`${getBaseUrl()}/api/tax-data/weekly`, {
      headers: { "X-Cron-Secret": cronSecret },
    });
    const body = await res.json();
    if (body.ok) {
      log("info", "tax_data_weekly_checked", {
        result: body.result,
        dataVersion: body.dataVersion,
      });
      recordJobResult("tax_data_check", startedAt, {
        ok: true,
        message: "Tax data checked",
      });
    } else if (!body.skipped) {
      log("warn", "tax_data_weekly_unexpected", { status: res.status });
      recordJobResult(
        "tax_data_check",
        startedAt,
        unexpectedResponse(res.status),
      );
    }
  } catch (err) {
    if (err instanceof Error)
      reportError(err, { context: "tax_data_weekly_check" });
    else log("error", "tax_data_weekly_failed", { error: String(err) });
    recordJobResult("tax_data_check", startedAt, FAILED_REQUEST);
  }
}
