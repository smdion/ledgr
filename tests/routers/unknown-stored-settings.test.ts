/**
 * A retirement setting stored with a value this version doesn't know (from a
 * downgrade, a hand edit or an old restore): the projection runs on the
 * setting's documented default and says so, and the stored value is kept.
 */
import "./setup-mocks";
import { vi, describe, it, expect, assert, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  seedAppSetting,
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "./setup";
import { SK_TAX_FILING_STATUS } from "@/lib/constants/settings-keys";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/lib/db/schema-sqlite";
import { contributionRouter } from "@/server/routers/contribution";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  projection: projectionRouter,
  retirement: retirementRouter,
});
vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));
// The strategy comparison's Simulations run in this thread, 5 trials each:
// these tests read its notes, never a rate.
vi.mock("@/server/services/simulation/monte-carlo-worker-client", async () => {
  const { calculateMonteCarlo } =
    await import("@/lib/pure/simulation/monte-carlo");
  return {
    runMonteCarloOffThread: async (
      input: Parameters<typeof calculateMonteCarlo>[0],
    ) => calculateMonteCarlo({ ...input, numTrials: 5 }),
    getMonteCarloProgress: () => null,
  };
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
type Settings = Partial<typeof schema.retirementSettings.$inferInsert>;

/** The standard household (a $100,000 401k) with retirement settings, these
 *  stored values written over them as a hand edit would. */
async function householdWith(stored: Settings) {
  const ctx = await createTestCaller();
  const db: BetterSQLite3Database<typeof schema> = ctx.db;
  const ids = seedStandardDataset(db);
  db.insert(schema.retirementSettings)
    .values({
      personId: ids.personId,
      returnAfterRetirement: "0.05",
      annualInflation: "0.03",
      filingStatus: "MFJ",
    })
    .run();
  seedFirstProfileWithRaise(db, null, {
    retirementAge: 65,
    endAge: 90,
    socialSecurityPia: "2500",
    ssStartAge: 67,
  });
  db.insert(schema.returnRateTable)
    .values({ age: 35, rateOfReturn: "0.07" })
    .run();
  db.update(schema.retirementSettings).set(stored).run();
  return { ctx, personId: ids.personId };
}

/** The stored retirement settings row, as it is now. */
function storedRow(ctx: Ctx, personId: number) {
  return ctx.db
    .select()
    .from(schema.retirementSettings)
    .where(eq(schema.retirementSettings.personId, personId))
    .get();
}

describe("a stored withdrawal strategy this version doesn't know", () => {
  let ctx: Ctx;
  let personId: number;
  const NOTE =
    'The saved spending strategy "bucket" isn\'t one this version knows, so the projection uses Fixed. Update Ledgr or pick a strategy.';

  beforeAll(async () => {
    ({ ctx, personId } = await householdWith({ withdrawalStrategy: "bucket" }));
  });
  afterAll(() => ctx.cleanup());

  it("the projection runs as Fixed and says so", async () => {
    const response = await ctx.caller.projection.computeProjection({});
    expect(response.result!.warnings).toContain(NOTE);
  });

  it("the strategy comparison runs and says so", async () => {
    const comparison = await ctx.caller.projection.computeStrategyComparison();
    expect("notes" in comparison ? comparison.notes : []).toContain(NOTE);
  });

  it("the stored key is kept", () => {
    expect(storedRow(ctx, personId)?.withdrawalStrategy).toBe("bucket");
  });
});

describe.each([
  ["0.25", 0.2, "25.00%", "20%"],
  ["-0.15", -0.1, "-15.00%", "-10%"],
])("a stored inflation rate of %s", (stored, rate, shown, held) => {
  let ctx: Ctx;
  let personId: number;
  const NOTE = `The saved inflation rate of ${shown} is outside -10% to 20%, so the projection uses ${held}. Set it again in Profiles → Retirement.`;

  beforeAll(async () => {
    ({ ctx, personId } = await householdWith({ annualInflation: stored }));
  });
  afterAll(() => ctx.cleanup());

  it("the projection, its settings and its prices read the held rate, with one note", async () => {
    const response = await ctx.caller.projection.computeProjection({});
    if (!response.result || !("settings" in response))
      throw new Error("the projection did not run");
    expect(Number(response.settings.annualInflation)).toBe(rate);
    // The fields that edit it show the stored one.
    expect(Number(response.settings.inflationHeld?.stored)).toBe(
      Number(stored),
    );
    expect(response.result.projectionByYear[1]!.priceLevel).toBe(1 + rate);
    expect(
      response.result.warnings.filter((w) => w.includes("nflation rate")),
    ).toEqual([NOTE]);
  });

  it("the readings and the Simulation's inputs read the held rate", async () => {
    const reading = await ctx.caller.projection.readings.getPlanSettings({});
    expect(reading.fixed?.inflation).toBe(rate);
    expect(reading.simulation?.inflation).toBe(rate);
    expect(reading.notes).toContain(NOTE);
  });

  it("Relocation's notes name it", async () => {
    const budget = ctx.db.select().from(schema.budgetProfiles).get()!;
    const result = await ctx.caller.projection.computeRelocationFiProjection({
      currentProfileId: budget.id,
      currentBudgetColumn: 0,
      relocationProfileId: budget.id,
      relocationBudgetColumn: 0,
    });
    assert(result && "projectionRows" in result);
    expect(result.notes).toContain(NOTE);
  });

  it("the stored rate is kept", () => {
    expect(Number(storedRow(ctx, personId)?.annualInflation)).toBe(
      Number(stored),
    );
  });
});

describe("a stored Retirement Profile filing status this version doesn't know", () => {
  let ctx: Ctx;
  let personId: number;
  const NOTE =
    "The Retirement Profile's saved filing status \"MFS\" isn't one this version knows, so the projection uses Auto (this year's status). Update Ledgr, or an admin can pick a filing status.";

  beforeAll(async () => {
    // A hand edit: the column's type admits only the four statuses.
    ({ ctx, personId } = await householdWith({
      filingStatus: "MFS" as never,
    }));
    // This year's status, which Auto reads.
    seedAppSetting(ctx.db, SK_TAX_FILING_STATUS, "MFJ");
  });
  afterAll(() => ctx.cleanup());

  it("the projection runs on Auto and says so, once", async () => {
    const response = await ctx.caller.projection.computeProjection({});
    expect(response.result!.warnings.filter((w) => w === NOTE)).toHaveLength(1);
  });

  it("this year's status reads it as Auto too (the high-income line)", async () => {
    const line = await ctx.caller.contribution.computeHighIncomeLine();
    expect(line.basis).not.toBe("MFS");
    expect(Number.isFinite(line.threshold)).toBe(true);
  });

  it("the stored status is kept, also by a save of another field", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId,
      returnAfterRetirement: "0.06",
      annualInflation: "0.03",
    });
    expect(storedRow(ctx, personId)).toMatchObject({
      returnAfterRetirement: "0.06",
      filingStatus: "MFS",
    });
  });
});

describe.each([
  [
    "withdrawalOrder",
    "an object (splits written into the order)",
    { "401k": 0.5, ira: 0.5 },
    "The saved withdrawal order isn't a list, so the projection uses the default order. Update Ledgr or set the order again.",
  ],
  [
    "withdrawalOrder",
    "a comma string",
    "401k,ira",
    "The saved withdrawal order isn't a list, so the projection uses the default order. Update Ledgr or set the order again.",
  ],
  [
    "withdrawalSplits",
    "a list",
    ["401k", "ira"],
    "The saved withdrawal splits aren't a share per account type, so the projection uses the default splits. Update Ledgr or set the splits again.",
  ],
  [
    "withdrawalSplits",
    "a string",
    "401k:0.5,ira:0.5",
    "The saved withdrawal splits aren't a share per account type, so the projection uses the default splits. Update Ledgr or set the splits again.",
  ],
  [
    "withdrawalSplits",
    "a record with a share that is text",
    { "401k": "x", ira: 0.5 },
    "The saved withdrawal splits hold a share that isn't a number from 0% to 100%, so the projection uses the default splits. Update Ledgr or set the splits again.",
  ],
  [
    "withdrawalSplits",
    "a record with a share above 100%",
    { "401k": 1.5, ira: -0.5 },
    "The saved withdrawal splits hold a share that isn't a number from 0% to 100%, so the projection uses the default splits. Update Ledgr or set the splits again.",
  ],
] as const)("a stored %s that is %s", (field, _, stored, NOTE) => {
  let ctx: Ctx;
  let personId: number;

  beforeAll(async () => {
    ({ ctx, personId } = await householdWith({ [field]: stored as never }));
  });
  afterAll(() => ctx.cleanup());

  it("the projection runs on the default and says so, once", async () => {
    const response = await ctx.caller.projection.computeProjection({});
    expect(response.result!.warnings.filter((w) => w === NOTE)).toHaveLength(1);
    // The Retirement page shows the routing the projection reads: the default.
    if (!("settings" in response)) throw new Error("no settings");
    expect(response.settings[field]).toBeNull();
  });

  it("the stored value is kept", () => {
    expect(storedRow(ctx, personId)?.[field]).toEqual(stored);
  });
});
