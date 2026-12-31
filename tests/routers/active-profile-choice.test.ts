/**
 * The active profile decides what the pages compute: each kind is switched the way its page does,
 * then the figures it feeds are read. With no Contribution or Salary Profile active, the pages show
 * no money of that kind and a plan run says so.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import {
  seedBudgetItem,
  seedBudgetProfile,
  seedContributionAccount,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedSalaryProfile,
  seedStandardDataset,
} from "./setup";
import { createTestCaller } from "./setup-app";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { activeProfileRunNotes } from "@/server/services/profiles/active-profile-notes";

let h: Awaited<ReturnType<typeof createTestCaller>>;
let jobId: number;
let personId: number;
beforeEach(async () => {
  h = await createTestCaller();
  ({ jobId, personId } = seedStandardDataset(h.db));
});
afterEach(() => h.cleanup());

const takeHome = async () =>
  (await h.caller.budget.computeActiveSummary())?.netMonthlyIncome;
const notes = async () =>
  activeProfileRunNotes(await fetchRetirementData(h.rawDb));

/** Profiles saving 5% and 10% of pay before tax. */
function savers(): number[] {
  const account = seedContributionAccount(h.db, { personId, jobId });
  return [5, 10].map((percent) =>
    seedContributionProfile(h.db, {
      name: `Saves ${percent}%`,
      contributionActiveFields: {
        contributionAccounts: {
          [String(account)]: {
            contributionMethod: "percent_of_salary",
            contributionValue: String(percent),
          },
        },
      },
    }),
  );
}

/** Profiles paying $60,000 and $90,000. */
const earners = () =>
  [60_000, 90_000].map((pay) =>
    seedSalaryProfile(h.db, {
      name: `Earns ${pay}`,
      salaries: { [String(jobId)]: { ...BLANK_SALARY_ENTRY, salary: pay } },
    }),
  );

describe("switching the active profile moves the figures it feeds", () => {
  it("Contribution: more saved before tax leaves less take-home; none active counts none, with a note", async () => {
    const [five, ten] = savers();
    const seen: Record<string, number> = {};
    for (const [name, id] of Object.entries({ five, ten, none: null })) {
      await h.caller.contributionProfile.setActive({ id: id! });
      seen[name] = (await takeHome())!;
      expect(await notes()).toEqual(
        id === null
          ? [
              "No Contribution Profile is active, so no contributions are counted. Make one active in Profiles and Plans.",
            ]
          : [],
      );
    }
    expect(seen["none"]).toBeGreaterThan(seen["five"]!);
    expect(seen["five"]).toBeGreaterThan(seen["ten"]!);
  });

  it("Salary: more pay leaves more take-home; none active counts none, with a note", async () => {
    const [sixty, ninety] = earners();
    await h.caller.salaryProfile.setActive({ id: sixty! });
    const lower = (await takeHome())!;
    await h.caller.salaryProfile.setActive({ id: ninety! });
    expect(await takeHome()).toBeGreaterThan(lower);
    expect(await notes()).toEqual([]);
    await h.caller.salaryProfile.setActive({ id: null });
    expect((await takeHome()) ?? 0).toBeLessThan(lower);
    expect(await notes()).toEqual([
      "No Salary Profile is active, so no salaries are counted. Make one active in Profiles and Plans.",
    ]);
  });

  it("Budget: the budget page totals the active one", async () => {
    const spend = async () =>
      (await h.caller.budget.computeActiveSummary())?.allColumnResults?.[0]
        ?.totalMonthly;
    const before = await spend();
    const lean = await seedBudgetProfile(h.db, "Lean", false);
    seedBudgetItem(h.db, lean, { amounts: [100] });
    expect(await spend()).toBe(before);
    await h.caller.budget.setActiveProfile({ id: lean });
    expect(await spend()).toBe(100);
  });

  it("Retirement: the projection runs on the active one's ages", async () => {
    h.db
      .insert(schema.retirementSettings)
      .values({ annualInflation: "0.03" })
      .run();
    const first = seedFirstProfileWithRaise(h.db, null, {
      retirementAge: 65,
      endAge: 95,
    });
    const early = await h.caller.retirement.retirementProfiles.duplicate({
      sourceProfileId: first,
      name: "Early",
    });
    h.db
      .update(schema.retirementProfilePeople)
      .set({ retirementAge: 55 })
      .where(eq(schema.retirementProfilePeople.profileId, early!.id))
      .run();
    const retiresAt = async () => {
      const meta = await h.caller.projection.getProjectionMetadata({});
      return "settings" in meta && meta.settings.retirementAge;
    };
    expect(await retiresAt()).toBe(65);
    await h.caller.retirement.retirementProfiles.setActive({ id: early!.id });
    expect(await retiresAt()).toBe(55);
  });
});
