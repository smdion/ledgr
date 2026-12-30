/**
 * The household's tax-return filing status (the active Retirement
 * Profile's) drives the household tax and the Roth IRA phase-out — not a
 * W-4, which is a withholding choice. Invented household only.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { createTestCallerFor, seedJob, seedPerson, TEST_NOW } from "./setup";
import { loadCapHousehold } from "@/server/services/contributions/cap-household";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { recommendationsFromFilingStatus } from "@/lib/pure/advice/recommendations-data";
import { paycheckRouter } from "@/server/routers/paycheck";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";
import { settingsRouter } from "@/server/routers/settings";
import { setRetirementBudget } from "./projection-coverage-helpers";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
  projection: projectionRouter,
  retirement: retirementRouter,
  settings: settingsRouter,
});

describe("paycheck: the household's filing status", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let personId: number;

  beforeAll(async () => {
    ctx = await createTestCaller();
    personId = await seedPerson(ctx.db, "Example Earner", "1985-06-15");
    ctx.db
      .update(schema.people)
      .set({ isPrimaryUser: true })
      .where(eq(schema.people.id, personId))
      .run();
    // Married, but withholding at the Single rate on the W-4.
    seedJob(ctx.db, personId, {
      employerName: "Example Co",
      annualSalary: "150000",
      payPeriod: "biweekly",
      payWeek: "even",
      startDate: "2020-01-01",
      w4FilingStatus: "Single",
    });
  });
  afterAll(() => ctx.cleanup());

  it("with no household setting and no profile status, a W-4 never stands in: none known, and Ledgr asks", async () => {
    const s = await ctx.caller.paycheck.computeSummary();
    expect(s.filingStatus).toBeNull();
    expect(s.filingStatusSource).toBeNull();
    expect(recommendationsFromFilingStatus(s.filingStatus)).toHaveLength(1);
    const people = ctx.db.select().from(schema.people).all();
    expect(
      (
        await loadCapHousehold(
          ctx.rawDb,
          people,
          {},
          TEST_NOW,
          TEST_NOW.getFullYear(),
        )
      ).filingStatus,
    ).toBe("");
  });

  it("the Retirement Profile's status applies when the household has none", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId,
      retirementAge: 65,
      endAge: 95,
      returnAfterRetirement: "0.06",
      annualInflation: "0.03",
      filingStatus: "MFJ",
    });
    const s = await ctx.caller.paycheck.computeSummary();
    expect(s.filingStatus).toBe("MFJ");
    expect(s.filingStatusSource).toBe("retirementProfile");
    expect(s.rothIra?.filingStatus).toBe("MFJ");
    expect(s.householdTax).not.toBeNull();
  });

  it("this year's return (the household setting) wins over the Retirement Profile's", async () => {
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: "HOH",
    });
    const s = await ctx.caller.paycheck.computeSummary();
    expect(s.filingStatus).toBe("HOH");
    expect(s.filingStatusSource).toBe("household");
    expect(s.rothIra?.filingStatus).toBe("HOH");
    const people = ctx.db.select().from(schema.people).all();
    expect(
      (
        await loadCapHousehold(
          ctx.rawDb,
          people,
          {},
          TEST_NOW,
          TEST_NOW.getFullYear(),
        )
      ).filingStatus,
    ).toBe("HOH");
    // Cleared: back to the profile's.
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: null,
    });
    expect((await ctx.caller.paycheck.computeSummary()).filingStatus).toBe(
      "MFJ",
    );
  });

  it("refuses a status Ledgr doesn't model", async () => {
    await expect(
      ctx.caller.settings.appSettings.upsert({
        key: "tax_filing_status",
        value: "MFS",
      }),
    ).rejects.toThrow(/tax_filing_status/);
  });
});

describe("loadCapHousehold: no setting and no job", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  beforeAll(async () => {
    ctx = await createTestCaller();
    await seedPerson(ctx.db, "No Job Yet", "1990-01-01");
  });
  afterAll(() => ctx.cleanup());

  it("is unknown, never assumed married", async () => {
    const people = ctx.db.select().from(schema.people).all();
    expect(
      (
        await loadCapHousehold(
          ctx.rawDb,
          people,
          {},
          TEST_NOW,
          TEST_NOW.getFullYear(),
        )
      ).filingStatus,
    ).toBe("");
  });
});

describe("a Retirement Profile's filing status: Auto, saves, the ask", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let personId: number;
  const base = {
    retirementAge: 65,
    endAge: 95,
    returnAfterRetirement: "0.06",
    annualInflation: "0.03",
  };
  const stored = () =>
    ctx.db
      .select({ f: schema.retirementSettings.filingStatus })
      .from(schema.retirementSettings)
      .where(eq(schema.retirementSettings.personId, personId))
      .get()?.f;
  const engineStatus = async () => {
    const data = await fetchRetirementData(ctx.rawDb, {});
    return (await buildEnginePayload(ctx.rawDb, data, { asOf: TEST_NOW }))
      ?.filingStatus;
  };

  beforeAll(async () => {
    ctx = await createTestCaller();
    // Retired: no job, so no W-4 to stand in.
    personId = await seedPerson(ctx.db, "Example Retiree", "1958-03-01");
    ctx.db
      .update(schema.people)
      .set({ isPrimaryUser: true })
      .where(eq(schema.people.id, personId))
      .run();
  });
  afterAll(() => ctx.cleanup());

  it("Auto is stored empty — never defaulted — and with nothing known the projection stops and asks", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId,
      ...base,
      filingStatus: null,
    });
    setRetirementBudget(ctx.db, 40_000);
    expect(stored()).toBeNull();
    expect(await engineStatus()).toBeNull();
    expect(await ctx.caller.projection.computeProjection({})).toEqual({
      result: null,
      notConfigured: "no_filing_status",
    });
    // The settings still load, so a status can be chosen there too.
    expect(await ctx.caller.projection.getProjectionMetadata({})).toMatchObject(
      { result: null, settings: { filingStatus: null } },
    );
    const s = await ctx.caller.paycheck.computeSummary();
    expect(s.filingStatus).toBeNull();
    expect(recommendationsFromFilingStatus(s.filingStatus)).toHaveLength(1);
  });

  it("Auto follows this year's filing status into the projection", async () => {
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: "HOH",
    });
    expect(await engineStatus()).toBe("HOH");
    const { result } = await ctx.caller.projection.computeProjection({});
    expect(result?.projectionByYear.length).toBeGreaterThan(0);
    expect(
      recommendationsFromFilingStatus(
        (await ctx.caller.paycheck.computeSummary()).filingStatus,
      ),
    ).toEqual([]);
  });

  it("a set profile status wins for retirement years; a save without it keeps it", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId,
      ...base,
      filingStatus: "Single",
    });
    expect(await engineStatus()).toBe("Single");
    // A save that doesn't send the field (another setting changed).
    await ctx.caller.retirement.retirementSettings.upsert({
      personId,
      ...base,
      retirementAge: 66,
    });
    expect(stored()).toBe("Single");
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: null,
    });
  });
});

describe("a status the upgrade filled from a W-4: unconfirmed until a write", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const MARKER = "tax_filing_status_upgrade";
  const marker = () =>
    ctx.db
      .select({ v: schema.appSettings.value })
      .from(schema.appSettings)
      .where(eq(schema.appSettings.key, MARKER))
      .get()?.v;
  const rows: [string, string][] = [
    ["tax_filing_status", "MFJ"],
    [MARKER, "fromW4"],
  ];
  const filled = () => {
    for (const [key, value] of rows)
      ctx.db
        .insert(schema.appSettings)
        .values({ key, value })
        .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
        .run();
  };

  beforeAll(async () => {
    ctx = await createTestCaller();
    await seedPerson(ctx.db, "Example Filer", "1985-06-15");
  });
  afterAll(() => ctx.cleanup());

  it("reads the stored status, named as the upgrade's W-4", async () => {
    filled();
    const s = await ctx.caller.paycheck.computeSummary();
    expect(s.filingStatus).toBe("MFJ");
    expect(s.filingStatusSource).toBe("upgradeW4");
  });

  it("a save of the status, the same one included, settles the marker", async () => {
    filled();
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: "MFJ",
    });
    expect(marker()).toBe("settled");
    expect(
      (await ctx.caller.paycheck.computeSummary()).filingStatusSource,
    ).toBe("household");
  });

  it("clearing the status, by either mutation, settles the marker", async () => {
    filled();
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: null,
    });
    expect(marker()).toBe("settled");
    filled();
    await ctx.caller.settings.appSettings.delete({ key: "tax_filing_status" });
    expect(marker()).toBe("settled");
  });

  it("another setting's write leaves the marker, and no setting write names the marker", async () => {
    filled();
    await ctx.caller.settings.appSettings.upsert({
      key: "theme",
      value: "dark",
    });
    expect(marker()).toBe("fromW4");
    await expect(
      ctx.caller.settings.appSettings.upsert({ key: MARKER, value: "settled" }),
    ).rejects.toThrow(/reload the page/);
    await expect(
      ctx.caller.settings.appSettings.delete({ key: MARKER }),
    ).rejects.toThrow(/reload the page/);
    expect(marker()).toBe("fromW4");
  });
});
