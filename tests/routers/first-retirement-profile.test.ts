/**
 * An install's first Retirement profile (adoptFirstRetirementProfile): made
 * by the first retirement settings save or onboarding completion, once, and
 * never on an install that already has a profile. An install that saved
 * settings before profiles could be made in-app (rows with no profile) is
 * adopted on its next save.
 */
import "./setup-mocks";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  seedPerson,
  seedRetirementProfile,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import {
  adoptFirstRetirementProfile,
  FIRST_RETIREMENT_PROFILE_NAME,
} from "@/server/services/profiles/first-retirement-profile";
import { retirementRouter } from "@/server/routers/retirement";
import { settingsRouter } from "@/server/routers/settings";
import { projectionRouter } from "@/server/routers/projection";

const createTestCaller = createTestCallerFor({
  retirement: retirementRouter,
  settings: settingsRouter,
  projection: projectionRouter,
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const anchor = {
  retirementAge: 65,
  endAge: 95,
  returnAfterRetirement: "0.05",
  annualInflation: "0.025",
};

let ctx: Ctx;
let primary: number;
let partner: number;

beforeEach(async () => {
  ctx = await createTestCaller();
  primary = await seedPerson(ctx.db, "Robin");
  partner = await seedPerson(ctx.db, "Sam");
  ctx.db
    .update(schema.people)
    .set({ isPrimaryUser: true })
    .where(eq(schema.people.id, primary))
    .run();
});
afterEach(() => ctx.cleanup());

const profiles = () => ctx.db.select().from(schema.retirementProfiles).all();
const settings = () => ctx.db.select().from(schema.retirementSettings).all();
const profilePeople = () =>
  ctx.db.select().from(schema.retirementProfilePeople).all();
const activeSetting = () =>
  ctx.db
    .select()
    .from(schema.appSettings)
    .all()
    .find((s) => s.key === SK_ACTIVE_RETIREMENT_PROFILE_ID)?.value;

/** A pre-v0.9.9 install's rows: saved settings with no profile. */
function seedUnprofiledSettings(personId: number) {
  const { retirementAge: _r, endAge: _e, ...row } = anchor;
  ctx.db
    .insert(schema.retirementSettings)
    .values({ personId, ...row })
    .run();
}

describe("first Retirement profile", () => {
  it("the first save makes it, with a row per person, and makes it active", async () => {
    const saved = await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
    });
    const [profile] = profiles();
    expect(profiles()).toHaveLength(1);
    expect(profile!.name).toBe(FIRST_RETIREMENT_PROFILE_NAME);
    expect(saved!.profileId).toBe(profile!.id);
    // Every person gets a settings row in it; the partner's is the primary's.
    expect(settings().map((r) => [r.personId, r.profileId])).toEqual(
      expect.arrayContaining([
        [primary, profile!.id],
        [partner, profile!.id],
      ]),
    );
    expect(settings()).toHaveLength(2);
    expect(activeSetting()).toBe(profile!.id);
    // The partner has no row of their own: the primary's figures.
    expect(
      profilePeople()
        .map((r) => [r.personId, r.retirementAge, r.endAge])
        .sort(),
    ).toEqual(
      [
        [primary, 65, 95],
        [partner, 65, 95],
      ].sort(),
    );
  });

  it("the tab's first save, with no raise rate, gives a projection its settings", async () => {
    const before = await ctx.caller.projection.getProjectionMetadata({});
    expect("settings" in before).toBe(false);
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      retirementAge: 62,
      endAge: 93,
      returnAfterRetirement: "0.07",
      annualInflation: "0.03",
    });
    const after = await ctx.caller.projection.getProjectionMetadata({});
    expect("settings" in after && after.settings.retirementAge).toBe(62);
  });

  it("a first save that sends no Social Security stores none, for every person", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
    });
    expect(profilePeople().map((r) => r.socialSecurityPia)).toEqual([
      null,
      null,
    ]);
  });

  it("a sent Social Security goes to the saver's row only, and a later save without it keeps it", async () => {
    const save = (more: { socialSecurityPia?: string }) =>
      ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        ...anchor,
        ...more,
      });
    await save({ socialSecurityPia: "1500" });
    await save({});
    const amountOf = (personId: number) =>
      profilePeople().find((r) => r.personId === personId)?.socialSecurityPia;
    expect(Number(amountOf(primary))).toBe(1500);
    expect(amountOf(partner)).toBeNull();
    // A later save's amount is not read: the per-person row is edited on its own.
    await save({ socialSecurityPia: "900" });
    expect(Number(amountOf(primary))).toBe(1500);
    expect(amountOf(partner)).toBeNull();
  });

  it("a first save's $0 is stored as $0, not as none", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
      socialSecurityPia: "0",
    });
    const own = profilePeople().find((r) => r.personId === primary);
    expect(own?.socialSecurityPia).not.toBeNull();
    expect(Number(own?.socialSecurityPia)).toBe(0);
  });

  it("refuses a negative Social Security and saves nothing", async () => {
    await expect(
      ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        ...anchor,
        socialSecurityPia: "-1",
      }),
    ).rejects.toThrow(/zero or more/);
    expect(settings()).toHaveLength(0);
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
    });
    await expect(
      ctx.caller.retirement.retirementProfilePeople.upsertPerson({
        profileId: profiles()[0]!.id,
        personId: primary,
        socialSecurityPia: "-1",
      }),
    ).rejects.toThrow(/zero or more/);
  });

  it("starts on the default FI rate, stored", async () => {
    seedUnprofiledSettings(partner);
    seedUnprofiledSettings(primary);
    const ages = { retirementAge: 65, endAge: 95 };
    await adoptFirstRetirementProfile(
      ctx.rawDb,
      new Map([
        [primary, ages],
        [partner, ages],
      ]),
    );
    expect(profiles().map((p) => Number(p.fiRate))).toEqual([0.04]);
  });

  it("a profile's first settings row sets its empty FI rate; later saves leave it", async () => {
    const id = await seedRetirementProfile(ctx.db, "No settings yet");
    const save = () =>
      ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        ...anchor,
      });
    expect(profiles()[0]!.fiRate).toBeNull();
    await save();
    expect(Number(profiles()[0]!.fiRate)).toBe(0.04);
    ctx.db.update(schema.retirementProfiles).set({ fiRate: "0.045" }).run();
    await save();
    expect(profiles().map((p) => [p.id, Number(p.fiRate)])).toEqual([
      [id, 0.045],
    ]);
  });

  it("repeated saves keep one profile and write into it", async () => {
    for (const retirementAge of [64, 63])
      await ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        ...anchor,
        retirementAge,
      });
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: partner,
      ...anchor,
    });
    expect(profiles()).toHaveLength(1);
    const id = profiles()[0]!.id;
    expect(settings().every((r) => r.profileId === id)).toBe(true);
    expect(settings()).toHaveLength(2);
    // The first save's ages made the row; a later save sends none to it.
    expect(
      profilePeople().find((r) => r.personId === primary)?.retirementAge,
    ).toBe(64);
  });

  it("two first saves at once make one profile", async () => {
    await Promise.all([
      ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        ...anchor,
      }),
      ctx.caller.retirement.retirementSettings.upsert({
        personId: partner,
        ...anchor,
        retirementAge: 60,
      }),
    ]);
    expect(profiles()).toHaveLength(1);
    const id = profiles()[0]!.id;
    expect(settings().map((r) => r.profileId)).toEqual([id, id]);
    expect(profilePeople()).toHaveLength(2);
  });

  it("adopts settings with no profile, each person's row from their own ages", async () => {
    seedUnprofiledSettings(primary);
    seedUnprofiledSettings(partner);
    const id = await adoptFirstRetirementProfile(
      ctx.rawDb,
      new Map([
        [primary, { retirementAge: 61, endAge: 92 }],
        [partner, { retirementAge: 58, endAge: 92 }],
      ]),
    );
    expect(profiles().map((p) => p.id)).toEqual([id]);
    expect(settings().map((r) => [r.personId, r.profileId])).toEqual(
      expect.arrayContaining([
        [primary, id],
        [partner, id],
      ]),
    );
    expect(settings()).toHaveLength(2);
    // Each person's own figures, not the primary's.
    expect(
      profilePeople()
        .map((r) => [r.personId, r.retirementAge])
        .sort(),
    ).toEqual(
      [
        [primary, 61],
        [partner, 58],
      ].sort(),
    );
    expect(activeSetting()).toBe(id);
  });

  it("refuses to adopt a settings row whose person's ages it isn't given", async () => {
    seedUnprofiledSettings(primary);
    seedUnprofiledSettings(partner);
    // The save sends only the saver's ages: the partner's row has none.
    await expect(
      ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        profileId: null,
        ...anchor,
        retirementAge: 61,
      }),
    ).rejects.toThrow(/Retirement age and end age are required/);
    expect(profiles()).toHaveLength(0);
    expect(profilePeople()).toHaveLength(0);
    expect(settings().every((r) => r.profileId == null)).toBe(true);
  });

  it("onboarding completion after the first save adds no profile, nor does the next save", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
    });
    await ctx.caller.settings.completeOnboarding();
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
    });
    expect(profiles()).toHaveLength(1);
    expect(settings()).toHaveLength(2);
  });

  it("a person with no saved settings can be edited in the first profile", async () => {
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      ...anchor,
    });
    const profileId = profiles()[0]!.id;
    await ctx.caller.retirement.retirementSettings.upsertPersonRaiseRate({
      profileId,
      personId: partner,
      salaryAnnualIncrease: "0.045",
    });
    expect(
      profilePeople().find((r) => r.personId === partner)?.salaryAnnualIncrease,
    ).toBe("0.045");
    expect(
      profilePeople().find((r) => r.personId === primary)?.salaryAnnualIncrease,
    ).toBeNull();
  });

  it("a raise starts blank; a typed 0 is stored as 0, a settings save keeps it, null clears it", async () => {
    const saveSettings = () =>
      ctx.caller.retirement.retirementSettings.upsert({
        personId: primary,
        ...anchor,
      });
    const saveRaise = (salaryAnnualIncrease: string | null) =>
      ctx.caller.retirement.retirementSettings.upsertPersonRaiseRate({
        profileId: profiles()[0]!.id,
        personId: primary,
        salaryAnnualIncrease,
      });
    const raise = () =>
      profilePeople().find((r) => r.personId === primary)?.salaryAnnualIncrease;
    await saveSettings();
    expect(raise()).toBeNull();
    await saveRaise("0");
    await saveSettings();
    expect(raise()).toBe("0");
    await saveRaise(null);
    expect(raise()).toBeNull();
  });

  it("onboarding completion before any settings makes no profile", async () => {
    await ctx.caller.settings.completeOnboarding();
    expect(profiles()).toHaveLength(0);
    expect(activeSetting()).toBeUndefined();
  });

  it("leaves an install that already has a profile untouched", async () => {
    const existing = await seedRetirementProfile(ctx.db, "Our Plan");
    // A stray row with no profile stays as it is.
    seedUnprofiledSettings(partner);
    expect(await adoptFirstRetirementProfile(ctx.rawDb)).toBeNull();
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: primary,
      profileId: null,
      ...anchor,
    });
    await ctx.caller.settings.completeOnboarding();
    expect(profiles().map((p) => [p.id, p.name])).toEqual([
      [existing, "Our Plan"],
    ]);
    expect(settings().filter((r) => r.profileId == null)).toHaveLength(2);
    expect(profilePeople()).toHaveLength(0);
    expect(activeSetting()).toBeUndefined();
  });
});
