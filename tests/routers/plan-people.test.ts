/**
 * Who the retirement plan is for, on households typed in through the app's own saves: the filing
 * status, the people, then the Retirement page's first form.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestCallerFor } from "./setup";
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
};

describe("the plan of a household with nobody working", () => {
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

  const planOf = async ({ status, born }: Household) => {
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
});
