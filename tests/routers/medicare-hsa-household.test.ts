/**
 * HSA saving past 65, from the month typed in Settings → People to what Contributions shows, a save
 * allows and the Projection's later years save. One invented household, worked by hand from the 2026
 * limits: self-only 4,400 and the 1,000 catch-up (Rev. Proc. 2025-19; IRC 223(b)(3)), and nothing
 * for a month on Medicare (223(b)(7)).
 *
 * Dana, born June 10, 1961, earns $120,000 and pays $5,000 a year into their own self-only HSA.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { contributionRouter } from "@/server/routers/contribution";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { peopleProcedures } from "@/server/routers/people";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
} from "./setup";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  contributionProfile: contributionProfileRouter,
  ...peopleProcedures,
});

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

const DANA = { name: "Dana", dateOfBirth: "1961-06-10", isPrimaryUser: true };

/** Dana on January 2 of `year`, with `yearly` going into the HSA. */
async function dana(year: number, yearly: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(year, 0, 2, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const personId = await seedPerson(t.db, DANA.name, DANA.dateOfBirth);
  seedJob(t.db, personId, { annualSalary: "120000" });
  const accountId = seedContributionAccount(t.db, {
    personId,
    accountType: "hsa",
    taxTreatment: "hsa",
    hsaCoverageType: "self_only",
  });
  const amount = (contributionValue: string) => ({
    contributionValue,
    contributionMethod: "fixed_annual" as const,
  });
  const profileId = seedContributionProfile(t.db, {
    contributionActiveFields: {
      contributionAccounts: { [String(accountId)]: amount(yearly) },
    },
  });
  t.db
    .insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId })
    .onConflictDoUpdate({
      target: sqliteSchema.appSettings.key,
      set: { value: profileId },
    })
    .run();
  return {
    medicareFrom: (medicareStart: string | null) =>
      t.caller.people.update({ id: personId, ...DANA, medicareStart }),
    save: (value: string) =>
      t.caller.contributionProfile.setAccountActiveFields({
        profileId,
        accountId,
        fields: amount(value),
      }),
    async card() {
      const { people } = await t.caller.contribution.computeSummary();
      return people[0]!.accountTypes.find((a) => a.categoryKey === "hsa")!;
    },
  };
}

const NOTE = (from: string) =>
  `With Medicare from ${from}, this limit is lower: no money can go into an HSA for the months from then on. Ledgr uses the month someone turns 65 unless Settings → People has another.`;

describe("an HSA past 65", () => {
  it("at 65 in June, the year's limit is five months of it: $2,250, and the card says why", async () => {
    const { card } = await dana(2026, "5000");
    // 5,400 × 5/12.
    expect(await card()).toMatchObject({
      limit: 2_250,
      employeeContrib: 2_250,
      overBy: 2_750,
      medicareNote: NOTE("June 2026"),
      capMessages: [
        `$2,750 over the IRS limit — set it to at most $2,250.00 a year. ${NOTE("June 2026")}`,
      ],
    });
  });

  it("a save over it is refused with the reason, and one at it goes through", async () => {
    const { save, card } = await dana(2026, "1000");
    await expect(save("5000")).rejects.toThrow(NOTE("June 2026"));
    await save("2250");
    expect(await card()).toMatchObject({ employeeContrib: 2_250, overBy: 0 });
  });

  it("the year after, nothing fits", async () => {
    const { card } = await dana(2027, "5000");
    expect(await card()).toMatchObject({
      limit: 0,
      employeeContrib: 0,
      medicareNote: NOTE("June 2026"),
    });
  });

  it("a later month typed in Settings gives the whole $5,400 back; cleared, 65 counts again", async () => {
    const { card, medicareFrom } = await dana(2026, "5000");
    await medicareFrom("2028-03");
    const later = await card();
    expect(later).toMatchObject({ limit: 5_400, overBy: 0 });
    expect(later.medicareNote).toBeUndefined();
    // January to August: 5,400 × 8/12.
    await medicareFrom("2026-09");
    expect((await card()).limit).toBe(3_600);
    await medicareFrom(null);
    expect((await card()).limit).toBe(2_250);
  });
});
