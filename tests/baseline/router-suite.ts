/**
 * The router baseline, shared by the SQLite and PostgreSQL files: seed each
 * household into a database migrated from empty, call every query in
 * PROCEDURES, and compare the headline figures read from the answers
 * (headline/) with `__baseline__/<household>.json`, and the plan's words
 * with `__text__/<household>.json`. See router-baseline.test.ts for the rule
 * that governs those files.
 *
 * Imports no app module at load (the PostgreSQL harness must point the db
 * module at its database first).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Caller, Household, SeededIds } from "./seed";
import { seedRecorded } from "./pin-runs";
import { HOUSEHOLDS } from "./households";
import {
  PROCEDURES,
  SKIPPED,
  DELETED_IN_V0100,
  callProcedure,
  procedureName,
} from "./procedures";
import { headlineFigures } from "./headline";
import type { Read } from "./headline/figures";
import { SAVED_DIRS, expectSaved } from "./headline/saved";
import { planText } from "./headline/text";

/** The clock every run reads: Saturday 2026-03-07, noon in Chicago. */
export const BASELINE_NOW = new Date("2026-03-07T18:00:00.000Z");

/** Set to rewrite the files from this run (SQLite only). See the header of
 *  router-baseline.test.ts for when that is allowed. */
export const REGENERATE = process.env.LEDGR_BASELINE_WRITE === "1";

/** Every query procedure on the app router, by dotted path. */
async function routerQueries(): Promise<string[]> {
  const { appRouter } = await import("@/server/routers");
  const procedures: Record<string, unknown> = appRouter._def.procedures;
  return Object.entries(procedures)
    .filter(([, p]) => isQuery(p))
    .map(([name]) => name)
    .sort();
}

function isQuery(procedure: unknown): boolean {
  if (procedure == null || !("_def" in Object(procedure))) return false;
  const def: unknown = (procedure as { _def: unknown })._def;
  return (def as { type?: unknown }).type === "query";
}

/** The answers a household has given, as the figures' readers ask for them. */
export function readerOf(answers: ReadonlyMap<string, unknown>): Read {
  return (path, variant) => {
    const name = variant ? `${path}[${variant}]` : path;
    if (!answers.has(name))
      throw new Error(`${name} gave no answer, or procedures.ts has no such`);
    return answers.get(name) as ReturnType<Read>;
  };
}

export interface RouterBaselineOptions {
  dialect: "sqlite" | "postgres";
  /** The households this file runs (SQLite splits them over three files so
   *  they run in parallel). */
  households: Household[];
  /** Run the checks over the whole baseline (every query covered, one
   *  file per household): once per dialect. */
  wholeBaselineChecks: boolean;
  /** A database migrated from empty and an admin caller on it. */
  open: () => Promise<{ caller: Caller; close: () => Promise<void> | void }>;
  /** Figures this dialect is known to get differently, by household, each
   *  by the name a failure gives it ("Budget > Yearly total"). */
  knownGaps?: Record<string, string[]>;
  timeout?: number;
}

export function defineRouterBaseline(opts: RouterBaselineOptions): void {
  const write = REGENERATE && opts.dialect === "sqlite";
  const timeout = opts.timeout ?? 60_000;

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
    // Nothing leaves the test: a procedure that would call an outside
    // service gets a network error, the same on every run.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network disabled in baseline"))),
    );
  });
  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  if (opts.wholeBaselineChecks) defineWholeBaselineChecks(write);

  describe.each(opts.households.map((h) => [h.key, h] as const))(
    "%s",
    (key, household) => {
      let caller: Caller;
      let ids: SeededIds;
      let close: () => Promise<void> | void = () => {};
      const answers = new Map<string, unknown>();

      beforeAll(async () => {
        const opened = await opts.open();
        caller = opened.caller;
        close = opened.close;
        ids = await seedRecorded(caller, household);
      }, timeout);

      afterAll(() => close());

      it.each(PROCEDURES.map((p) => [procedureName(p), p] as const))(
        "%s answers",
        async (name, procedure) => {
          const input = procedure.input?.({ household, ids });
          // null: this household has nothing to call it with.
          answers.set(
            name,
            input === null
              ? undefined
              : await callProcedure(caller, procedure, input),
          );
        },
        timeout,
      );

      it("the headline figures are the saved ones", () => {
        expectSaved(
          path.join(SAVED_DIRS.figures, `${key}.json`),
          headlineFigures(readerOf(answers)),
          { write, except: opts.knownGaps?.[key] },
        );
      });

      it("the Coast FIRE reading with no input is the page's", () => {
        const read = readerOf(answers);
        const saved = read("projection.readings.getCoastFire", "saved");
        expect(saved).toEqual(read("projection.readings.getCoastFire", "page"));
        // The page's cached run is found, so its half is compared too.
        expect(saved?.simulated).toBeTruthy();
      });

      it("the plan's words are the saved ones", () => {
        expectSaved(
          path.join(SAVED_DIRS.text, `${key}.json`),
          planText(readerOf(answers)),
          { write },
        );
      });
    },
  );
}

function defineWholeBaselineChecks(write: boolean): void {
  it("covers every query on the app router, called or skipped with a reason", async () => {
    const covered = new Set([
      ...PROCEDURES.map((p) => p.path),
      ...Object.keys(SKIPPED),
    ]);
    // Before and after commits 28–31 land: their queries may still exist.
    const queries = (await routerQueries()).filter(
      (q) => !(q in DELETED_IN_V0100),
    );
    expect([...covered].sort()).toEqual(queries);
  });

  it.each(Object.values(SAVED_DIRS))(
    "%s has one file per household, and no other",
    (dir) => {
      if (write) return;
      const expected = HOUSEHOLDS.map((h) => `${h.key}.json`);
      expect(fs.readdirSync(dir).sort()).toEqual(expected.sort());
    },
  );
}
