/** Each kind's active profile by name for the chat: the one each page
 *  resolves, and none where none is active. */
import "../../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_SALARY_PROFILE_ID } from "@/lib/constants/settings-keys";
import { activeProfileNames } from "@/server/data/active-profile-names";
import { upsertSetting } from "@/server/data/settings";
import { seedStandardDataset, viewerSession } from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

describe("activeProfileNames", () => {
  it("names none where a fresh household has no profile of the kind", async () => {
    const { rawDb, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    expect(await activeProfileNames(rawDb)).toMatchObject({
      retirement: null,
      budget: null,
    });
  });

  it("names the active Budget profile and the saved active Salary Profile", async () => {
    const { db, rawDb, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    seedStandardDataset(db);
    const [salary] = db
      .insert(schema.salaryProfiles)
      .values({ name: "Raise year" })
      .returning({ id: schema.salaryProfiles.id })
      .all();
    await upsertSetting(rawDb, SK_ACTIVE_SALARY_PROFILE_ID, salary?.id);
    expect(await activeProfileNames(rawDb)).toMatchObject({
      salary: "Raise year",
      budget: "Main Budget",
    });
  });
});
