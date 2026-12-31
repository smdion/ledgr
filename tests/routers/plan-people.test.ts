/**
 * Who the retirement plan is for, on households typed in through the app's own saves: the filing
 * status, the people, then the Retirement page's first form.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestCallerFor, seedJob } from "./setup";
import { readsOf } from "@/server/data/request-scope";
import { profilePlanAges } from "@/server/services/profiles/plan-ages";
import { householdWithdrawalsStart } from "@/server/services/profiles/retirement-year";
import { projectionNotCovered } from "@/lib/config/plan-exclusions";
import { peopleProcedures } from "@/server/routers/people";
import { retirementRouter } from "@/server/routers/retirement";
import { settingsRouter } from "@/server/routers/settings";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";

const createTestCaller = createTestCallerFor({
  ...peopleProcedures,
  retirement: retirementRouter,
  settings: settingsRouter,
});

type Household = {
  status: "Single" | "HOH" | "MFJ";
  /** Dates of birth; the first is the primary person. */
  born: string[];
  /** Who has a job, by their place in `born`. */
  working?: number[];
};

describe("who the plan is for", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const asOf = new Date("2026-08-14T12:00:00");

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(asOf);
    ctx = await createTestCaller();
  });
  afterEach(() => {
    ctx.cleanup();
    vi.useRealTimers();
  });

  const planOf = async ({ status, born, working = [] }: Household) => {
    const { caller, rawDb } = ctx;
    await caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value: status,
    });
    const ids: number[] = [];
    for (const [i, dateOfBirth] of born.entries()) {
      const person = await caller.people.create({
        name: `Example ${i + 1}`,
        dateOfBirth,
        isPrimaryUser: i === 0,
      });
      ids.push(person!.id);
    }
    await caller.retirement.retirementSettings.upsert({
      personId: ids[0]!,
      retirementAge: 65,
      endAge: 95,
      returnAfterRetirement: "0.05",
      annualInflation: "0.03",
    });
    for (const i of working)
      seedJob(ctx.db, ids[i]!, { annualSalary: "90000" });
    const payload = await buildEnginePayload(
      rawDb,
      await fetchRetirementData(rawDb, {}),
      { asOf },
    );
    return payload!;
  };
  const notesOf = async (household: Household) =>
    (await planOf(household)).baseEngineInput.inputWarnings ?? [];

  const partners = ["1957-04-02", "1959-09-20"];

  it("two retired partners who aren't married: the note that one return is wrong for them", async () => {
    expect(await notesOf({ status: "Single", born: partners })).toContain(
      projectionNotCovered("twoRetired"),
    );
  });

  it("the same two married: no such note", async () => {
    const notes = await notesOf({ status: "MFJ", born: partners });
    expect(notes.join()).not.toContain("Not covered");
  });

  /** The plan's dates and who it asks about, and the two other readers of the retirement year. */
  const datesOf = async (household: Household) => {
    const { baseEngineInput: input, ...payload } = await planOf(household);
    const profile = await ctx.caller.retirement.retirementProfiles.list();
    const ages = await profilePlanAges(
      ctx.rawDb,
      asOf,
      profile[0]!.id,
      readsOf(ctx.rawDb),
    );
    const start = await householdWithdrawalsStart(ctx.rawDb, asOf);
    expect(ages?.withdrawalsStartYear).toBe(input.withdrawalsStartYear);
    expect(ages?.projectionEndYear).toBe(input.projectionEndYear);
    expect(start).toBe(input.withdrawalsStartYear);
    return {
      retires: input.withdrawalsStartYear,
      ends: input.projectionEndYear,
      people: payload.household.perPersonSettings.map((p) => p.name),
    };
  };
  const couple = ["Example 1", "Example 2"];

  it("a retired couple with a grandchild of 14: the couple's own dates", async () => {
    // Everyone retires at 65 and the plan runs to 95: born 1957 and 1963, 2028 and 2058. The
    // grandchild, born 2012, made it 2077 and 2107.
    const born = ["1957-04-02", "1963-09-20", "2012-05-05"];
    expect(await datesOf({ status: "MFJ", born })).toEqual({
      retires: 2028,
      ends: 2058,
      people: couple,
    });
  });

  it("a working couple with two small children: the plan ends at the younger one's 95", async () => {
    const born = ["1991-04-02", "1992-09-20", "2015-05-05", "2018-05-05"];
    expect(await datesOf({ status: "MFJ", born, working: [0, 1] })).toEqual({
      retires: 2057,
      ends: 2087,
      people: couple,
    });
  });

  it("a single parent: the plan is theirs alone", async () => {
    const born = ["1981-04-02", "2017-05-05"];
    expect(await datesOf({ status: "HOH", born, working: [0] })).toEqual({
      retires: 2046,
      ends: 2076,
      people: ["Example 1"],
    });
  });

  it("a retired single parent with a child in college: theirs alone, and no note about two people", async () => {
    const household: Household = {
      status: "HOH",
      born: ["1961-04-02", "2007-05-05"],
    };
    expect(await datesOf(household)).toEqual({
      retires: 2026,
      ends: 2056,
      people: ["Example 1"],
    });
    const { baseEngineInput } = (await buildEnginePayload(
      ctx.rawDb,
      await fetchRetirementData(ctx.rawDb, {}),
      { asOf },
    ))!;
    expect(baseEngineInput.inputWarnings ?? []).not.toContain(
      projectionNotCovered("twoRetired"),
    );
  });

  it("a couple with a parent who has no pay: the parent isn't in the plan", async () => {
    const born = ["1991-04-02", "1992-09-20", "1954-05-05"];
    expect(await datesOf({ status: "MFJ", born, working: [0, 1] })).toEqual({
      retires: 2057,
      ends: 2087,
      people: couple,
    });
  });

  it("two partners who aren't married: both are in the plan", async () => {
    expect(await datesOf({ status: "Single", born: partners })).toEqual({
      retires: 2024,
      ends: 2054,
      people: couple,
    });
  });
});
