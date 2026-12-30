/**
 * The split retirement year caps its rows' parts together, with or without a "Changes by year"
 * switch: a switch to the plan's own profile changes nothing there. Fictional household.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  createTestCallerFor,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerson,
  seedPerformanceAccount,
  seedSnapshot,
} from "../../../../routers/setup";
import { seedGrowthRates } from "../../../../helpers/growth-seed";
import * as schema from "@/lib/db/schema-sqlite";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";

const createTestCaller = createTestCallerFor({});
const NOW = new Date("2026-08-14T12:00:00Z");
const PLAN = {
  retirementAge: 65,
  endAge: 95,
  socialSecurityPia: "0",
  ssStartAge: 67,
};

// Sam and Alex, married filing jointly, each put $500 a month into an HSA on family coverage,
// which shares one family limit. They retire in 2050: Sam on March 31, Alex on September 30.
describe("the split retirement year's parts, capped together", () => {
  const contexts: Awaited<ReturnType<typeof createTestCaller>>[] = [];
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterAll(() => {
    contexts.forEach((c) => c.cleanup());
    vi.useRealTimers();
  });

  /** The engine input; with `switchYear`, the plan switches to its own profile then. */
  async function planOf(switchYear?: number) {
    const ctx = await createTestCaller();
    contexts.push(ctx);
    const { db } = ctx;
    const people = [
      { name: "Sam", endDate: "2050-03-31" },
      { name: "Alex", endDate: "2050-09-30" },
    ];
    const ids: number[] = [];
    for (const { name } of people) {
      // 65 in October 2050: neither is on Medicare while they still save.
      const personId = await seedPerson(db, name, "1985-10-15");
      ids.push(personId);
      db.insert(schema.retirementSettings)
        .values({
          personId,
          returnAfterRetirement: "0.04",
          annualInflation: "0.03",
          filingStatus: "MFJ",
        })
        .run();
    }
    seedFirstProfileWithRaise(db, null, new Map(ids.map((id) => [id, PLAN])));
    seedGrowthRates(db, [{ age: 0, rate: 0.05 }]);
    const performanceAccountId = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: ids[0]!,
    });
    seedSnapshot(db, "2026-08-14", [
      { performanceAccountId, amount: "40000", taxType: "preTax" },
    ]);
    const contributionAccounts = Object.fromEntries(
      people.map(({ endDate }, i) => {
        const personId = ids[i]!;
        const jobId = seedJob(db, personId, {
          startDate: "2020-01-01",
          endDate,
          annualSalary: "90000",
          payPeriod: "monthly",
        });
        const { id } = db
          .insert(schema.contributionAccounts)
          .values({
            personId,
            jobId,
            accountType: "hsa",
            parentCategory: "Retirement",
            taxTreatment: "hsa",
            hsaCoverageType: "family",
            employerMatchType: "none",
            ownership: "individual",
            isActive: true,
          })
          .returning({ id: schema.contributionAccounts.id })
          .get();
        const entry = {
          contributionValue: "500",
          contributionMethod: "fixed_monthly",
        };
        return [String(id), entry];
      }),
    );
    const contributionProfileId = seedContributionProfile(db, {
      name: "Monthly amounts",
      contributionActiveFields: { contributionAccounts },
    });
    if (switchYear !== undefined)
      db.insert(schema.retirementSalaryOverrides)
        .values({
          personId: ids[0]!,
          projectionYear: switchYear,
          overrideSalary: "90000",
          contributionProfileId,
        })
        .run();
    const data = await fetchRetirementData(ctx.rawDb, {
      contributionProfileId,
    });
    return (await buildEnginePayload(ctx.rawDb, data, { asOf: NOW }))!
      .baseEngineInput;
  }

  /** Each HSA's money in 2050, Sam's first: the part its split-year entry holds. */
  const in2050 = (plan: Awaited<ReturnType<typeof planOf>>) => {
    const step = (plan.profileSwitches ?? [])
      .filter((s) => s.year <= 2050)
      .at(-1);
    const specs = step?.contributionSpecs ?? plan.contributionSpecs!;
    return specs.map((s) => s.partYear![2050]!.left);
  };

  // Whole years, $12,000 is over the family limit, and Sam's row takes its room first. Sam's 3
  // checks and Alex's 9 are $1,500 and $4,500: $6,000 in all, under nine months of the limit and
  // each one's catch-up ($8,062.50), so both hold.
  it("holds Sam's 3 checks and Alex's 9, $1,500 and $4,500, without a switch", async () => {
    expect(in2050(await planOf())).toEqual([1500, 4500]);
  });

  it("reads the same with a switch to the plan's own profile", async () => {
    expect(in2050(await planOf(2030))).toEqual([1500, 4500]);
  });
});
