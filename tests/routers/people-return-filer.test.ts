/**
 * people.setReturnFiler and people.getReturnSetup: who files a one-person return is stored as an app
 * setting, cleared with null, refused for someone outside the household, and read back only while
 * it names someone; this year's status and the active Retirement Profile's come with it.
 */
import "./setup-mocks";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  createTestCallerFor,
  seedAppSetting,
  seedPerson,
  viewerSession,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { peopleProcedures } from "@/server/routers/people";
import {
  SK_TAX_FILING_STATUS,
  SK_TAX_RETURN_FILER,
} from "@/lib/constants/settings-keys";

const createTestCaller = createTestCallerFor({ ...peopleProcedures });

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

describe("people.setReturnFiler", () => {
  let t: Ctx;
  let ann: number;
  let ben: number;

  beforeEach(async () => {
    t = await createTestCaller();
    ann = await seedPerson(t.db, "Ann", "1960-05-01");
    ben = await seedPerson(t.db, "Ben", "1990-02-10");
    seedAppSetting(t.db, SK_TAX_FILING_STATUS, "HOH");
  });
  afterEach(() => t.cleanup());

  it("reads no filer until one is chosen, with this year's status", async () => {
    expect(await t.caller.people.getReturnSetup()).toEqual({
      filingStatus: "HOH",
      profileFilingStatus: null,
      filerId: null,
    });
  });

  it("reads the active Retirement Profile's status; one it doesn't know reads as Auto", async () => {
    t.db
      .insert(schema.retirementSettings)
      .values({
        personId: ann,
        retirementAge: 65,
        endAge: 95,
        returnAfterRetirement: "0.06",
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    expect(await t.caller.people.getReturnSetup()).toMatchObject({
      filingStatus: "HOH",
      profileFilingStatus: "Single",
    });
    t.sqlite.exec("UPDATE retirement_settings SET filing_status = 'Other'");
    expect(
      (await t.caller.people.getReturnSetup()).profileFilingStatus,
    ).toBeNull();
  });

  it("stores the filer, and null clears it", async () => {
    await t.caller.people.setReturnFiler({ personId: ben });
    expect((await t.caller.people.getReturnSetup()).filerId).toBe(ben);
    await t.caller.people.setReturnFiler({ personId: null });
    expect((await t.caller.people.getReturnSetup()).filerId).toBeNull();
  });

  it("refuses someone outside the household, keeping the stored filer", async () => {
    await t.caller.people.setReturnFiler({ personId: ann });
    await expect(
      t.caller.people.setReturnFiler({ personId: 9_999 }),
    ).rejects.toThrow(/No such person/);
    expect((await t.caller.people.getReturnSetup()).filerId).toBe(ann);
  });

  it("a stored filer who is gone reads as none", async () => {
    await t.caller.people.setReturnFiler({ personId: ben });
    await t.caller.people.delete({ id: ben });
    expect((await t.caller.people.getReturnSetup()).filerId).toBeNull();
  });

  it("a stored value that isn't an id reads as none", async () => {
    seedAppSetting(t.db, SK_TAX_RETURN_FILER, "Ann");
    expect((await t.caller.people.getReturnSetup()).filerId).toBeNull();
  });

  it("is an admin's", async () => {
    const viewer = await createTestCaller(viewerSession);
    try {
      await expect(
        viewer.caller.people.setReturnFiler({ personId: null }),
      ).rejects.toThrow();
    } finally {
      viewer.cleanup();
    }
  });
});
