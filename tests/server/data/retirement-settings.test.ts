/**
 * `loadActiveRetirementSettings` (server/data/retirement-settings.ts): the
 * one read of the active profile's household row that the high-income line,
 * the caps and Relocation share. Guards profile independence (RULES): the
 * active profile's row, the lowest id when the setting is unset or stale.
 */
import "../../helpers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { readsOf } from "@/server/data/request-scope";
import { createTestDb, type TestDbContext } from "../../helpers/db-harness";

describe("loadActiveRetirementSettings", () => {
  let ctx: TestDbContext;
  let firstProfile: number;
  let secondProfile: number;

  beforeAll(async () => {
    ctx = await createTestDb();
    const profile = (name: string) =>
      ctx.db
        .insert(schema.retirementProfiles)
        .values({ name })
        .returning({ id: schema.retirementProfiles.id })
        .get().id;
    firstProfile = profile("First");
    secondProfile = profile("Second");
    // Each row's inflation rate tells it apart.
    const row = (profileId: number, annualInflation: string) =>
      ctx.db
        .insert(schema.retirementSettings)
        .values({ profileId, annualInflation })
        .run();
    // The second profile's row first: array order must not pick it.
    row(secondProfile, "0.04");
    row(firstProfile, "0.02");
  });

  afterAll(() => ctx.cleanup());

  const setting = (value: unknown) => [
    { key: "active_retirement_profile_id", value },
  ];

  it("reads the active profile's row", async () => {
    const row = await loadActiveRetirementSettings(
      readsOf(ctx.rawDb),
      setting(secondProfile),
    );
    expect(row?.annualInflation).toBe("0.04");
  });

  it("falls back to the lowest profile id when the setting is unset or stale", async () => {
    for (const appSettings of [[], setting(9999)]) {
      const row = await loadActiveRetirementSettings(
        readsOf(ctx.rawDb),
        appSettings,
      );
      expect(row?.annualInflation).toBe("0.02");
    }
  });
});
