/**
 * A married household's HSA under one shared family limit (Pub 969): the figures beside the
 * money read the limit the cap holds it to. Invented household, 2026 tables (family 8,750,
 * self-only 4,400, Rev. Proc. 2025-19) and 2025's (family 8,550, catch-up 1,000).
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
} from "./setup";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_TAX_FILING_STATUS } from "@/lib/constants/settings-keys";
import { contributionRouter } from "@/server/routers/contribution";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});
type Caller = Awaited<ReturnType<typeof createTestCaller>>;

type Hsa = {
  personId: number | null;
  coverage: "self_only" | "family";
  ownership?: "individual" | "joint";
  /** Money put in for 2025 before its April 15 deadline. */
  priorYear?: string;
};

/** Alex and Sam (each with a job), filing `filing`, with `rows` of HSA money at $1,000 a year. */
async function summaryOf(
  t: Caller,
  filing: string,
  rows: (people: { alex: number; sam: number }) => Hsa[],
  samBirthDate = "1985-07-20",
  samJob: Parameters<typeof seedJob>[2] = {},
  alexBirthDate = "1984-03-02",
) {
  const alex = await seedPerson(t.db, "Alex", alexBirthDate);
  const sam = await seedPerson(t.db, "Sam", samBirthDate);
  const jobs = new Map(
    [alex, sam].map((p) => [
      p,
      seedJob(t.db, p, { annualSalary: "90000", ...(p === sam && samJob) }),
    ]),
  );
  const ids = rows({ alex, sam }).map((r) =>
    seedContributionAccount(t.db, {
      personId: r.personId,
      jobId: r.personId === null ? null : jobs.get(r.personId)!,
      accountType: "hsa",
      taxTreatment: "hsa",
      hsaCoverageType: r.coverage,
      ownership: r.ownership ?? "individual",
      ...(r.priorYear
        ? { priorYearContribAmount: r.priorYear, priorYearContribYear: 2025 }
        : {}),
    }),
  );
  const profileId = seedContributionProfile(t.db, {
    name: "HSA",
    contributionActiveFields: {
      contributionAccounts: Object.fromEntries(
        ids.map((id) => [
          String(id),
          { contributionValue: "1000", contributionMethod: "fixed_annual" },
        ]),
      ),
    },
  });
  t.db
    .insert(schema.appSettings)
    .values({ key: SK_TAX_FILING_STATUS, value: filing })
    .run();
  return t.caller.contribution.computeSummary({
    contributionProfileId: profileId,
  });
}

describe("a shared family limit the tax data can't size", () => {
  it("one spouse's catch-up missing: both cards say so", async () => {
    await withCaller(createTestCaller, async (t) => {
      t.db
        .delete(schema.contributionLimits)
        .where(eq(schema.contributionLimits.limitType, "hsa_catchup_limit"))
        .run();
      const result = await summaryOf(
        t,
        "MFJ",
        ({ alex, sam }) => [
          { personId: alex, coverage: "family" },
          { personId: sam, coverage: "family" },
        ],
        undefined,
        undefined,
        "1969-03-02", // 57 this year: the catch-up is Alex's
      );
      for (const p of result.people) {
        const card = p.accountTypes.find((a) => a.categoryKey === "hsa")!;
        expect(card.isLimitMissing).toBe(true);
        expect(card.capMessages).toEqual([
          expect.stringContaining("tax data lacks this IRS limit"),
        ]);
      }
    });
  });
});

describe("a joint HSA row's limit", () => {
  it("reads the shared family limit the cap holds it to, whatever its own coverage", async () => {
    await withCaller(createTestCaller, async (t) => {
      // Married, Alex on Family: the household shares one family limit.
      const result = await summaryOf(t, "MFJ", ({ alex }) => [
        { personId: alex, coverage: "family" },
        { personId: null, coverage: "self_only", ownership: "joint" },
      ]);
      const joint = result.jointAccountTypes.find(
        (a) => a.categoryKey === "hsa",
      )!;
      expect(joint.limit).toBe(8750);
      expect(joint.limitCoverage).toBe("family");
      // The row's own stored coverage is still shown as stored.
      expect(joint.hsaCoverageType).toBe("self_only");
    });
  });

  it.each([
    {
      // $8,750, and its one owner's $1,000 from 55: the other's goes in an HSA of their own.
      who: "spouses on Family, both 55 or over",
      coverage: "family" as const,
      born: ["1969-03-02", "1970-07-20"] as const,
      limit: 9_750,
    },
    {
      who: "spouses on Family, one 55 or over",
      coverage: "family" as const,
      born: ["1969-03-02", "1985-07-20"] as const,
      limit: 9_750,
    },
    {
      // Nothing is shared: its one owner has their own $4,400.
      who: "spouses on Self Only",
      coverage: "self_only" as const,
      born: ["1984-03-02", "1985-07-20"] as const,
      limit: 4_400,
    },
  ])(
    "is one owner's, as the cap holds it: $who",
    async ({ coverage, born, limit }) => {
      await withCaller(createTestCaller, async (t) => {
        const result = await summaryOf(
          t,
          "MFJ",
          () => [{ personId: null, coverage, ownership: "joint" }],
          born[1],
          {},
          born[0],
        );
        const joint = result.jointAccountTypes.find(
          (a) => a.categoryKey === "hsa",
        )!;
        expect(joint.limit).toBe(limit);
      });
    },
  );

  it("keeps the row's own coverage when no one shares a family limit", async () => {
    await withCaller(createTestCaller, async (t) => {
      // Two single filers share nothing: its one owner has their own $8,750 on Family.
      const result = await summaryOf(t, "Single", () => [
        { personId: null, coverage: "family", ownership: "joint" },
      ]);
      const joint = result.jointAccountTypes.find(
        (a) => a.categoryKey === "hsa",
      )!;
      expect(joint.limit).toBe(8_750);
      expect(joint.limitCoverage).toBe("family");
    });
  });
});

describe("the prior year's HSA room before its April 15 deadline", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-10T12:00:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Each spouse's 2025 HSA room, married: Alex Self Only with $1,000, Sam `sam` with $2,000. */
  async function priorYearRoom(sam: Hsa["coverage"], samBirthDate?: string) {
    return withCaller(createTestCaller, async (t) => {
      const result = await summaryOf(
        t,
        "MFJ",
        ({ alex, sam: samId }) => [
          { personId: alex, coverage: "self_only", priorYear: "1000" },
          { personId: samId, coverage: sam, priorYear: "2000" },
        ],
        samBirthDate,
      );
      return result.people.map(
        (p) => p.accountTypes.find((a) => a.categoryKey === "hsa")!.priorYear!,
      );
    });
  }

  it("counts both spouses' money against a family limit they share", async () => {
    const [alex, sam] = await priorYearRoom("family");
    // 2025's family limit less Alex's $1,000 and Sam's $2,000.
    expect(alex).toMatchObject({ amount: 1000, limit: 8550, remaining: 5550 });
    expect(sam).toMatchObject({ amount: 2000, limit: 8550, remaining: 5550 });
  });

  it("takes nothing off the other's room for money inside a spouse's own catch-up", async () => {
    // Sam is 56 at the end of 2025: the $1,000 catch-up holds $1,000 of Sam's $2,000.
    const [alex, sam] = await priorYearRoom("family", "1969-07-20");
    expect(alex).toMatchObject({ limit: 8550, remaining: 6550 });
    // Sam's room: $9,550 less Sam's $2,000 and Alex's $1,000.
    expect(sam).toMatchObject({ limit: 9550, remaining: 6550 });
  });

  it("leaves each spouse's own limit alone when no family limit is shared", async () => {
    const [alex, sam] = await priorYearRoom("self_only");
    expect(alex).toMatchObject({ limit: 4300, remaining: 3300 });
    expect(sam).toMatchObject({ limit: 4300, remaining: 2300 });
  });
});

describe("a shared family HSA room when a spouse's job ends mid-year", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-10T12:00:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts the other spouse's money this tax year, not a whole year's", async () => {
    await withCaller(createTestCaller, async (t) => {
      // Sam's monthly job ends Jun 30: 6 of 12 checks, so $500 of Sam's $1,000 a year.
      const result = await summaryOf(
        t,
        "MFJ",
        ({ alex, sam }) => [
          { personId: alex, coverage: "family" },
          { personId: sam, coverage: "family" },
        ],
        "1985-07-20",
        { payPeriod: "monthly", endDate: "2026-06-30" },
      );
      const [alex, sam] = result.people.map((p) =>
        p.accountTypes.find((a) => a.categoryKey === "hsa")!,
      );
      expect(sam!.views.projected.employeeContrib).toBe(500);
      // 2026's family limit less Alex's $1,000 and Sam's $500.
      expect(alex!.views.projected.fundingMissing).toBe(7250);
      expect(sam!.views.projected.fundingMissing).toBe(7250);
    });
  });
});
