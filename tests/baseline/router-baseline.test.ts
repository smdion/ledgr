/**
 * Behavior baseline, part c: the headline figures of 17 invented
 * households, on SQLite, in three files so they run in parallel. This file
 * runs the six review households with a paycheck;
 * router-baseline-retired.test.ts the four with none;
 * router-baseline-ledgers.test.ts the seven ledger households.
 * router-baseline-postgres.test.ts runs all 17 on PostgreSQL against the
 * same files.
 *
 * Each household (households.ts) is seeded through the app's write
 * procedures into a database migrated from empty, with the clock fixed at
 * BASELINE_NOW, simulations seeded and run at BASELINE_TRIALS trials, and
 * no network. Every query (procedures.ts; the ones it skips are listed there
 * with the reason) is called and must answer. The figures a page shows
 * (headline/, by page and by name) are read from the answers and must equal
 * `__baseline__/<household>.json`; the plan's notes, and why each account is
 * open or locked, must equal `__text__/<household>.json`. A field that no
 * figure reads is not compared: an answer can change its shape and its minor
 * fields. The files say what the code does today, not what it should do.
 *
 * THE BASELINE RULE:
 * - A commit that moves no figure leaves every saved value as it is.
 * - A figure that changes is a bug in the change, unless the maintainer
 *   signed it.
 * - A figure someone reads that is missing here is added to its page's file
 *   in headline/; one that is gone from the app is taken off it.
 * - CI checks this against the merge base (scripts/check-ratchets.ts); a
 *   re-record carries a `Figure-change:` line.
 *
 * Regenerating is only on SQLite:
 *
 *   LEDGR_BASELINE_WRITE=1 pnpm test tests/baseline/router-baseline.test.ts \
 *     tests/baseline/router-baseline-retired.test.ts \
 *     tests/baseline/router-baseline-ledgers.test.ts
 *
 * then `pnpm tsx scripts/baseline-diff.ts` prints each figure that moved.
 */
// First: the SQLite harness's mocks, then the baseline's.
import "../routers/setup-mocks";
import "./mocks";
import { createTestCaller } from "../routers/setup-app";
import { defineRouterBaseline } from "./router-suite";
import { REVIEWED_HOUSEHOLDS } from "./households-reviewed";

defineRouterBaseline({
  dialect: "sqlite",
  households: REVIEWED_HOUSEHOLDS.filter((h) => h.jobs.length > 0),
  wholeBaselineChecks: true,
  open: async () => {
    const { caller, cleanup } = await createTestCaller();
    return { caller, close: cleanup };
  },
});
