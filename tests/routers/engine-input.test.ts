/**
 * `prepareEngineInput` (server/services/projection/projection-run.ts): the one
 * engine-input assembly the projection procedures share. Guards the
 * cross-path rule: every procedure runs the payload's
 * base with `buildDecumulationDefaults` and the "Changes by year" a caller
 * sent, or the Retirement Profile's saved rows when it sent none, in that key
 * order.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { LUMP_SUM_SHAPE_CONVERTER } from "@/lib/db/migrate/v0128-lump-sum-shape";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedRetirementProfile,
} from "./setup";
import { shippedTaxTables } from "../helpers/tax-data";
import {
  buildDecumulationDefaults,
  prepareEngineInput,
  resolveProjectionOverrides,
} from "@/server/services/projection/projection-run";
import {
  savedSetRows,
  unreadableYear,
} from "@/server/services/projection/saved-override-rows";
import { retirementRouter } from "@/server/routers/retirement";
import {
  createReadMemo,
  createRequestScope,
  type ReadMemo,
} from "@/server/data/request-scope";
import type { Db } from "@/lib/db";

const createCaller = createTestCallerFor({
  retirement: retirementRouter,
});

/** A household with one Retirement Profile, whose plan `plan` names. */
async function createTestCaller() {
  const ctx = await createCaller();
  const retirementProfileId = await seedRetirementProfile(ctx.db);
  return { ...ctx, plan: { retirementProfileId } };
}

/** A call's db and scope, as a procedure gets them (no memo: every read runs). */
const requestCtx = (db: Db, memo?: ReadMemo) => ({
  db,
  scope: createRequestScope(db, new Date(), undefined, memo),
});

const SETTINGS = {
  fiRate: 0.04,
  withdrawalStrategy: "fixed",
  withdrawalRoutingMode: "waterfall",
} as Parameters<typeof buildDecumulationDefaults>[0];
const RATES: Parameters<typeof buildDecumulationDefaults>[1] = {
  traditionalFallbackRate: 0.22,
  roth: 0,
  brokerage: 0.15,
  taxDataYear: 2026,
  ...shippedTaxTables(2026),
};
const PLAN = { settings: SETTINGS, fiRate: 0.04, distributionTaxRates: RATES };
const SAVED = [{ year: 2031, contributionRate: 0 }];

describe("prepareEngineInput", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const payloadOf = (retirementProfileId: number) => ({
    plan: { ...PLAN, retirementProfileId },
    baseEngineInput: { currentAge: 40, profileSwitches: undefined },
  });
  let payload: ReturnType<typeof payloadOf>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    const profileId = ctx.plan.retirementProfileId;
    payload = payloadOf(profileId);
    await ctx.caller.retirement.projectionOverrides.save({
      overrideType: "accumulation",
      profileId,
      overrides: SAVED,
    });
  });
  afterAll(() => ctx.cleanup());

  it("another Retirement Profile's plan doesn't read this one's saved rows", async () => {
    const other = await seedRetirementProfile(ctx.db, "Other");
    const out = await prepareEngineInput(
      requestCtx(ctx.rawDb),
      payloadOf(other),
      {},
    );
    expect(out.accumulationOverrides).toEqual([]);
  });

  it("spreads the base, then the resolved defaults, then both override lists", async () => {
    const out = await prepareEngineInput(requestCtx(ctx.rawDb), payload, {});
    expect(Object.keys(out)).toEqual([
      "currentAge",
      "profileSwitches",
      "decumulationDefaults",
      "accumulationOverrides",
      "decumulationOverrides",
    ]);
    expect(out.decumulationDefaults).toEqual(
      buildDecumulationDefaults(SETTINGS, RATES),
    );
  });

  it("reads the saved rows when the caller sends none", async () => {
    const out = await prepareEngineInput(requestCtx(ctx.rawDb), payload, {});
    expect(out.accumulationOverrides).toEqual(SAVED);
    expect(out.decumulationOverrides).toEqual([]);
  });

  it("uses the caller's lists over the saved ones", async () => {
    const sent = [{ year: 2035, contributionRate: 0.1 }];
    const out = await prepareEngineInput(requestCtx(ctx.rawDb), payload, {
      accumulationOverrides: sent,
    });
    expect(out.accumulationOverrides).toEqual(sent);
  });

  it("passes the Brokerage page's planned withdrawals to the engine", async () => {
    const brokerageWithdrawals = [
      { id: "w", year: 2030, amount: 20_000, label: "Invented" },
    ];
    const out = await prepareEngineInput(requestCtx(ctx.rawDb), payload, {
      brokerageWithdrawals,
    });
    expect(out.brokerageWithdrawals).toEqual(brokerageWithdrawals);
  });
});

describe("buildDecumulationDefaults", () => {
  it("uses the saved routing, order and splits", () => {
    const saved = {
      withdrawalRoutingMode: "percentage",
      withdrawalOrder: ["ira", "401k"],
      withdrawalSplits: { ira: 0.25, "401k": 0.75 },
    };
    expect(
      buildDecumulationDefaults({ ...SETTINGS, ...saved }, RATES),
    ).toMatchObject(saved);
  });

  it("never runs on a routing it doesn't have", () => {
    expect(() =>
      buildDecumulationDefaults(
        { ...SETTINGS, withdrawalRoutingMode: "glide_path" },
        RATES,
      ),
    ).toThrow();
  });
});

describe('the saved "Changes by year" with per-category fields', () => {
  it("applies a saved set that sets only some categories (a tax split, a withdrawal tax preference)", async () => {
    const ctx = await createTestCaller();
    try {
      const accumulation = [{ year: 2031, taxSplits: { "401k": 0.5 } }];
      const decumulation = [
        {
          year: 2045,
          withdrawalTaxPreference: { "401k": "roth" },
          withdrawalSplits: { brokerage: 1 },
          withdrawalAccountCaps: { "401k": 40000 },
        },
      ];
      const profileId = ctx.plan.retirementProfileId;
      await ctx.caller.retirement.projectionOverrides.save({
        overrideType: "accumulation",
        profileId,
        overrides: accumulation,
      });
      await ctx.caller.retirement.projectionOverrides.save({
        overrideType: "decumulation",
        profileId,
        overrides: decumulation,
      });
      const out = await prepareEngineInput(
        requestCtx(ctx.rawDb),
        {
          plan: { ...PLAN, ...ctx.plan },
          baseEngineInput: {},
        },
        {},
      );
      expect(out.accumulationOverrides).toEqual(accumulation);
      expect(out.decumulationOverrides).toEqual(decumulation);
    } finally {
      ctx.cleanup();
    }
  });
});

describe("savedSetRows", () => {
  it("reads an entry whole or not at all: a bad field, lump sum, year or reset leaves out its year", () => {
    const good = { year: 2045, rothBracketTarget: 0.12 };
    const bad = [
      {
        year: 2040,
        withdrawalRoutingMode: "glide",
        rothConversionTarget: 0.1,
      },
      { year: 2041, withdrawalTaxPreference: { "401k": "after_tax" } },
      { year: 2042, lumpSums: [{ amount: "5000", targetAccount: "401k" }] },
      "2043",
      { year: "2044", rothBracketTarget: 0.22 },
    ];
    const read = savedSetRows("decumulation", [...bad, good]);
    expect(read).toEqual({ rows: [good], unreadable: bad });
    expect(read.unreadable.map(unreadableYear)).toEqual([
      "2040",
      "2041",
      "2042",
      "a year",
      "2044",
    ]);
    const reset = { year: 2032, reset: "yes", contributionRate: 0.1 };
    expect(savedSetRows("accumulation", [reset]).unreadable).toEqual([reset]);
  });
});

describe("resolveProjectionOverrides, one request", () => {
  it("reads each saved set once however many plan readings resolve it", async () => {
    const ctx = await createTestCaller();
    try {
      await ctx.caller.retirement.projectionOverrides.save({
        overrideType: "accumulation",
        profileId: ctx.plan.retirementProfileId,
        overrides: SAVED,
      });
      const request = requestCtx(ctx.rawDb, createReadMemo());
      const select = vi.spyOn(ctx.rawDb, "select");
      const first = await resolveProjectionOverrides(request, ctx.plan, {});
      const second = await resolveProjectionOverrides(request, ctx.plan, {});
      // One read for both kinds, not one per kind and call.
      expect(select).toHaveBeenCalledTimes(1);
      expect(second).toEqual(first);
      expect(first.accumulationOverrides).toEqual(SAVED);
    } finally {
      vi.restoreAllMocks();
      ctx.cleanup();
    }
  });
});

describe("projectionOverrides.save", () => {
  it("refuses a set its kind's shape refuses, and stores a set as sent", async () => {
    const ctx = await createTestCaller();
    try {
      const save = ctx.caller.retirement.projectionOverrides.save;
      const profileId = ctx.plan.retirementProfileId;
      await expect(
        save({
          overrideType: "decumulation",
          profileId,
          overrides: [{ year: "2040", withdrawalRoutingMode: "waterfall" }],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        save({
          overrideType: "brokerage",
          overrides: [{ id: "a", year: 2030, amount: "500" }],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      // A key the engine doesn't read (the editor's personName) is kept.
      const sent = [
        { year: 2030, personName: "Invented", contributionRate: 0.1 },
      ];
      await save({ overrideType: "accumulation", profileId, overrides: sent });
      expect(
        await ctx.caller.retirement.projectionOverrides.get({
          overrideType: "accumulation",
          profileId,
        }),
      ).toEqual(sent);
      const events = [
        {
          id: "e1",
          year: "2030",
          amount: "-1000",
          targetAccount: "brokerage",
          targetAccountName: "",
          targetOwnerName: "",
          taxType: "",
          label: "Invented withdrawal",
        },
      ];
      await save({ overrideType: "brokerage", overrides: events });
      expect(
        await ctx.caller.retirement.projectionOverrides.get({
          overrideType: "brokerage",
        }),
      ).toEqual([{ ...events[0], targetPerformanceAccountId: null }]);
    } finally {
      ctx.cleanup();
    }
  });

  it("stores each lump sum whole, so the old-shapes tag finds nothing to add", async () => {
    const ctx = await createTestCaller();
    try {
      const { save } = ctx.caller.retirement.projectionOverrides;
      const lumpSum = { amount: 1000, targetAccount: "401k" };
      const accountId = seedPerformanceAccount(ctx.db);
      const joint = { ...lumpSum, targetPerformanceAccountId: accountId };
      const overrides = [{ year: 2040, lumpSums: [lumpSum, joint] }];
      const profileId = ctx.plan.retirementProfileId;
      await save({ overrideType: "accumulation", profileId, overrides });
      await save({ overrideType: "decumulation", profileId, overrides });
      const rows = ctx.db.select().from(schema.projectionOverrides).all();
      const whole = { taxType: "traditional", targetOwnerName: "" };
      for (const row of rows)
        expect(row.overrides).toEqual([
          {
            year: 2040,
            lumpSums: [
              { ...lumpSum, ...whole, targetPerformanceAccountId: null },
              { ...joint, ...whole, targetOwnerPersonId: null },
            ],
          },
        ]);
      expect(
        LUMP_SUM_SHAPE_CONVERTER.convert({
          projection_overrides: rows.map((r) => ({
            id: r.id,
            override_type: r.overrideType,
            overrides: r.overrides,
          })),
        }).updates,
      ).toEqual([]);
    } finally {
      ctx.cleanup();
    }
  });
});
