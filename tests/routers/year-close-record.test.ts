/**
 * Closing a year keeps one record of what can't be rebuilt later: the plan's verdict, the target
 * mix, the employer match terms and the take-home estimate, each as its own reading gives it. A
 * reading that is missing or throws is named and never stops the close. Invented households, with
 * the clock in December 2026 and in January 2027.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import type { YearCloseRecord } from "@/lib/db/shapes/year-close-record";
import {
  adminSession,
  seedContributionAccount,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import { createTestCaller } from "./setup-app";
import { investor } from "../server/tools/chat-eval/households";
import { recordedMatchTerms } from "@/lib/pure/net-worth/year-close-record";
import { activeProfileNames } from "@/server/data/active-profile-names";
import { computePaycheckSummary } from "@/server/services/paycheck/summary";
import { assetMixReading } from "@/server/services/readings/asset-mix";
import { planVerdictReading } from "@/server/services/readings/plan-verdict";

vi.mock("@/server/data/active-profile-names", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/data/active-profile-names")>();
  return { activeProfileNames: vi.fn(actual.activeProfileNames) };
});
vi.mock("@/lib/pure/net-worth/year-close-record", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/pure/net-worth/year-close-record")
    >();
  return { ...actual, recordedMatchTerms: vi.fn(actual.recordedMatchTerms) };
});
vi.mock("@/server/services/paycheck/summary", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/services/paycheck/summary")>();
  return { computePaycheckSummary: vi.fn(actual.computePaycheckSummary) };
});
vi.mock("@/server/services/readings/asset-mix", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/services/readings/asset-mix")
    >();
  return { assetMixReading: vi.fn(actual.assetMixReading) };
});
vi.mock("@/server/services/readings/plan-verdict", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/services/readings/plan-verdict")
    >();
  return { planVerdictReading: vi.fn(actual.planVerdictReading) };
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
const DECEMBER = new Date(2026, 11, 20, 12);
const JANUARY = new Date(2027, 0, 5, 12);
const FAILED = { status: "notRecorded", reason: "failed" };
const NOT_SET_UP = { status: "notRecorded", reason: "notSetUp" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: DECEMBER });
});
afterEach(() => {
  vi.useRealTimers();
});

/** `seed`'s household, with an account to close `year` on. */
async function household(
  seed: (db: Ctx["db"]) => void | Promise<unknown>,
  run: (ctx: Ctx) => Promise<void>,
  year = 2026,
) {
  const ctx = await createTestCaller(adminSession);
  try {
    await seed(ctx.db);
    const performanceAccountId =
      ctx.db.select().from(schema.performanceAccounts).get()?.id ??
      seedPerformanceAccount(ctx.db);
    ctx.db
      .insert(schema.accountPerformance)
      .values({
        year,
        performanceAccountId,
        institution: "Example Funds",
        accountLabel: "401k",
        beginningBalance: "1000",
        totalContributions: "500",
        yearlyGainLoss: "100",
        endingBalance: "1600",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    await run(ctx);
  } finally {
    ctx.cleanup();
  }
}

const records = ({ db }: Ctx) =>
  db.select().from(schema.yearCloseRecords).all();

async function closeYear(ctx: Ctx, year = 2026): Promise<YearCloseRecord> {
  await ctx.caller.performance.finalizeYear({ year });
  const rows = records(ctx);
  expect(rows).toHaveLength(1);
  return rows[0]!.record;
}

function isClosed({ db }: Ctx, year = 2026) {
  const rows = db
    .select()
    .from(schema.annualPerformance)
    .where(eq(schema.annualPerformance.year, year))
    .all();
  return rows.length > 0 && rows.every((row) => row.isFinalized);
}

/** Alex's 401(k) through the current job matches 50% of the first 6% of pay. */
async function matchedInvestor(db: Ctx["db"]) {
  await investor(db);
  db.update(schema.contributionAccounts)
    .set({
      employerMatchType: "percent_of_contribution",
      employerMatchValue: "50",
      employerMatchRate: "0.5",
      employerMaxMatchPct: "0.06",
    })
    .run();
}

const MATCH = { kind: "percent", rate: 0.5, capOfPay: 0.06 };

describe("closing a year with everything set", () => {
  it("records each part as its own reading gives it, with the profiles it came from", () =>
    household(matchedInvestor, async (ctx) => {
      const { readings } = ctx.caller.projection;
      const verdict = await readings.getPlanVerdict();
      const mix = await readings.getAssetMix();
      const paycheck = await ctx.caller.paycheck.computeSummary();
      const record = await closeYear(ctx);

      expect(records(ctx)[0]).toMatchObject({
        year: 2026,
        recordedOn: "2026-12-20",
      });
      expect(record.profiles).toMatchObject({
        contribution: "Saving",
        budget: "Home Budget",
        retirement: mix.target.glidePath.profile?.name,
      });
      expect(record.verdict).toMatchObject({
        status: "recorded",
        kind: verdict.verdict.kind,
        leads: verdict.leads,
        projection: { firstYear: verdict.asOf?.year },
        simulation: { absent: "notRun" },
      });
      expect(record.targetMix).toEqual({
        status: "recorded",
        glidePath: {
          key: "custom",
          label: mix.target.glidePath.label,
          source: null,
        },
        age: mix.target.age,
        classes: [
          { name: "Example Stocks", target: 0.6 },
          { name: "Example Bonds", target: 0.4 },
        ],
      });
      expect(record.matchTerms).toMatchObject({
        status: "recorded",
        pricedFor: "2026-12-20",
        complete: true,
        accounts: [{ person: "Alex", accountType: "401k", terms: MATCH }],
      });
      expect(record.takeHome).toMatchObject({
        status: "recorded",
        pricedFor: "2026-12-20",
        estimate: true,
        taxYear: 2026,
        gross: paycheck.householdIncome?.gross,
        regular: paycheck.householdIncome?.netRegular,
        bonus: paycheck.householdIncome?.netBonus,
        people: [{ person: "Alex" }, { person: "Sam" }],
      });
    }));

  it("in January, reads the pay and the match of the year that ended", () =>
    household(matchedInvestor, async (ctx) => {
      const december = await closeYear(ctx);
      ctx.db.delete(schema.annualPerformance).run();
      vi.setSystemTime(JANUARY);
      // Alex leaves on Jan 2: the job was held through the year that ended.
      ctx.db
        .update(schema.jobs)
        .set({ endDate: "2027-01-02" })
        .where(eq(schema.jobs.employerName, "TestCo"))
        .run();
      const january = await closeYear(ctx);
      expect(records(ctx)[0]?.recordedOn).toBe("2027-01-05");
      expect(january.matchTerms).toMatchObject({
        pricedFor: "2026-12-31",
        accounts: [{ person: "Alex", terms: MATCH }],
      });
      expect(january.takeHome).toMatchObject({
        pricedFor: "2026-12-31",
        taxYear: 2026,
        gross: "gross" in december.takeHome ? december.takeHome.gross : null,
      });
    }));

  it("leaves a past employer's match out", () =>
    household(
      async (db) => {
        await matchedInvestor(db);
        db.update(schema.jobs)
          .set({ endDate: "2026-06-30" })
          .where(eq(schema.jobs.employerName, "TestCo"))
          .run();
      },
      async (ctx) => {
        expect((await closeYear(ctx)).matchTerms).toMatchObject({
          status: "recorded",
          accounts: [],
        });
      },
    ));

  it("says the match terms may be incomplete when a stored entry can't be read", () =>
    household(
      async (db) => {
        await matchedInvestor(db);
        db.update(schema.contributionProfiles)
          .set({
            contributionActiveFields: { contributionAccounts: { "1": 7 } },
          } as never)
          .run();
      },
      async (ctx) => {
        expect((await closeYear(ctx)).matchTerms).toMatchObject({
          status: "recorded",
          complete: false,
        });
      },
    ));

  it("says the match terms may be incomplete when a matched account has no contribution set", () =>
    household(
      async (db) => {
        await matchedInvestor(db);
        db.update(schema.contributionProfiles)
          .set({
            contributionActiveFields: {
              contributionAccounts: {},
              deductions: {},
            },
          })
          .run();
      },
      async (ctx) => {
        const { matchTerms, takeHome } = await closeYear(ctx);
        expect(matchTerms).toMatchObject({ complete: false, accounts: [] });
        expect(takeHome).toMatchObject({
          leftOut: [{ person: "Alex", why: ["contributionNotSet"] }],
        });
      },
    ));

  it("names a person whose pay counts only part of the year", () =>
    household(
      async (db) => {
        const alex = await seedPerson(db, "Alex");
        seedJob(db, alex, { startDate: "2026-07-01" });
      },
      async (ctx) => {
        expect((await closeYear(ctx)).takeHome).toMatchObject({
          status: "recorded",
          leftOut: [{ person: "Alex", why: ["startedThisYear"] }],
        });
      },
    ));
});

describe("closing a year with parts missing", () => {
  it.each<[string, (db: Ctx["db"]) => void | Promise<unknown>]>([
    ["nobody listed", () => undefined],
    ["one retired person with no job", (db) => seedPerson(db, "Alex")],
  ])("with %s, closes and names each missing part", (_, seed) =>
    household(seed, async (ctx) => {
      const record = await closeYear(ctx);
      expect(isClosed(ctx)).toBe(true);
      expect(record.verdict).toEqual(NOT_SET_UP);
      expect(record.takeHome).toEqual({
        status: "notRecorded",
        reason: "noPay",
      });
    }),
  );

  it("with no active Contribution Profile, the match isn't set up; no glide path row, the mix can't be used", () =>
    household(
      async (db) => {
        await investor(db);
        db.delete(schema.retirementProfileGlidePaths).run();
        db.delete(schema.appSettings)
          .where(eq(schema.appSettings.key, "active_contrib_profile_id"))
          .run();
      },
      async (ctx) => {
        const record = await closeYear(ctx);
        expect(record.matchTerms).toEqual(NOT_SET_UP);
        expect(record.targetMix).toEqual({
          status: "notRecorded",
          reason: "cantBeUsed",
        });
      },
    ));

  const broken = () => {
    throw new Error("no such table");
  };
  it.each<[keyof YearCloseRecord, () => unknown, object | null]>([
    [
      "verdict",
      () => vi.mocked(planVerdictReading).mockImplementationOnce(broken),
      FAILED,
    ],
    [
      "targetMix",
      () => vi.mocked(assetMixReading).mockImplementationOnce(broken),
      FAILED,
    ],
    [
      "matchTerms",
      () => vi.mocked(recordedMatchTerms).mockImplementationOnce(broken),
      FAILED,
    ],
    [
      "takeHome",
      () => vi.mocked(computePaycheckSummary).mockImplementationOnce(broken),
      FAILED,
    ],
    [
      "profiles",
      () => vi.mocked(activeProfileNames).mockImplementationOnce(broken),
      null,
    ],
  ])(
    "when the %s reading throws, the year still closes and the rest is kept",
    (part, breakReading, missing) =>
      household(matchedInvestor, async (ctx) => {
        const logged = vi.spyOn(console, "error").mockReturnValue();
        breakReading();
        const record = await closeYear(ctx);
        expect(isClosed(ctx)).toBe(true);
        const { [part]: failed, ...rest } = record;
        expect(failed).toEqual(missing);
        for (const kept of Object.values(rest))
          expect(kept).not.toMatchObject({ status: "notRecorded" });
        expect(logged.mock.calls.join()).toContain(
          "year_close_record_part_failed",
        );
        logged.mockRestore();
      }),
  );
});

describe("closing a year again, late, or with a joint account", () => {
  it("a refused second close leaves the record as it is", () =>
    household(matchedInvestor, async (ctx) => {
      await closeYear(ctx);
      const before = records(ctx);
      vi.setSystemTime(JANUARY);
      await expect(
        ctx.caller.performance.finalizeYear({ year: 2026 }),
      ).rejects.toThrow(/already finalized/);
      expect(records(ctx)).toEqual(before);
    }));

  it("a year open again gets a whole new record in place of the old one", () =>
    household(matchedInvestor, async (ctx) => {
      ctx.db
        .insert(schema.yearCloseRecords)
        .values({
          year: 2026,
          recordedOn: "2026-12-01",
          record: { stale: true } as never,
        })
        .run();
      expect(await closeYear(ctx)).not.toHaveProperty("stale");
      expect(records(ctx)[0]?.recordedOn).toBe("2026-12-20");
    }));

  it("a year closed two years late gets no record, and one written nearer it stays", async () => {
    const lateClose = (seeded: { year: number; recordedOn: string }[]) =>
      household(
        matchedInvestor,
        async (ctx) => {
          for (const row of seeded)
            ctx.db
              .insert(schema.yearCloseRecords)
              .values({ ...row, record: { nearer: true } as never })
              .run();
          const before = records(ctx);
          await ctx.caller.performance.finalizeYear({ year: 2024 });
          expect(isClosed(ctx, 2024)).toBe(true);
          expect(records(ctx)).toEqual(before);
        },
        2024,
      );
    await lateClose([]);
    await lateClose([{ year: 2024, recordedOn: "2025-01-05" }]);
  });

  it("an account with no job keeps its match, and a joint one names no person", () =>
    household(
      async (db) => {
        await matchedInvestor(db);
        const id = seedContributionAccount(db, {
          accountType: "ira",
          ownership: "joint",
          employerMatchType: "fixed_annual",
          employerMatchValue: "300",
        });
        const profile = db.select().from(schema.contributionProfiles).all();
        const saving = profile.find((p) => p.name === "Saving")!;
        const { contributionAccounts, ...others } =
          saving.contributionActiveFields as {
            contributionAccounts: Record<string, unknown>;
          };
        db.update(schema.contributionProfiles)
          .set({
            contributionActiveFields: {
              ...others,
              contributionAccounts: {
                ...contributionAccounts,
                [String(id)]: {
                  contributionMethod: "fixed_annual",
                  contributionValue: "1000",
                },
              },
            } as never,
          })
          .where(eq(schema.contributionProfiles.id, saving.id))
          .run();
      },
      async (ctx) => {
        const { matchTerms } = await closeYear(ctx);
        expect(matchTerms).toMatchObject({
          accounts: [
            { person: "Alex", terms: MATCH },
            { person: null, terms: { kind: "flat", perYear: 300 } },
          ],
        });
      },
    ));
});
