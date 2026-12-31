/**
 * Changes by year belong to one Retirement Profile: a change on one is not on another, a duplicate
 * starts with its source's, and deleting a profile deletes its own. The Brokerage page's planned
 * events are the household's, whatever happens to a profile.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  firstRetirementProfileId,
  seedPerson,
} from "./setup";
import { retirementRouter } from "@/server/routers/retirement";

const createTestCaller = createTestCallerFor({ retirement: retirementRouter });

/** Whole, so a save adds nothing to it. */
const LUMP_SUM = [
  {
    year: 2030,
    lumpSums: [
      {
        amount: 5000,
        targetAccount: "ira",
        taxType: "traditional" as const,
        targetOwnerName: "",
        targetPerformanceAccountId: null,
      },
    ],
  },
];
const ORDER = [{ year: 2050, withdrawalOrder: ["401k", "ira"] }];
const EVENT = [
  {
    id: "e1",
    year: "2030",
    amount: "-1000",
    targetAccount: "brokerage",
    targetAccountName: "",
    targetOwnerName: "",
    targetPerformanceAccountId: null,
    taxType: "",
    label: "Invented",
  },
];

describe("Changes by year of a Retirement Profile", () => {
  let t: Awaited<ReturnType<typeof createTestCaller>>;
  let personId: number;
  let base: number;

  beforeEach(async () => {
    t = await createTestCaller();
    personId = await seedPerson(t.db, "Alex", "1988-03-04");
    // The first settings save makes the first profile.
    await t.caller.retirement.retirementSettings.upsert({
      personId,
      retirementAge: 65,
      endAge: 95,
      annualInflation: "0.03",
    });
    base = firstRetirementProfileId(t.db);
    const { projectionOverrides, retirementSalaryOverrides } =
      t.caller.retirement;
    await projectionOverrides.save({
      overrideType: "accumulation",
      profileId: base,
      overrides: LUMP_SUM,
    });
    await projectionOverrides.save({
      overrideType: "decumulation",
      profileId: base,
      overrides: ORDER,
    });
    await projectionOverrides.save({
      overrideType: "brokerage",
      overrides: EVENT,
    });
    await retirementSalaryOverrides.create({
      profileId: base,
      personId,
      projectionYear: 2030,
      overrideSalary: "90000",
    });
  });
  afterEach(() => t.cleanup());

  /** What each kind holds for a profile, and its salary changes. */
  const changesOf = async (profileId: number) => {
    const { projectionOverrides, retirementSalaryOverrides } =
      t.caller.retirement;
    const salaries = await retirementSalaryOverrides.list();
    return {
      accumulation: await projectionOverrides.get({
        overrideType: "accumulation",
        profileId,
      }),
      decumulation: await projectionOverrides.get({
        overrideType: "decumulation",
        profileId,
      }),
      salaries: salaries
        .filter((s) => s.profileId === profileId)
        .map((s) => [s.projectionYear, Number(s.overrideSalary)]),
    };
  };
  const AS_SAVED = {
    accumulation: LUMP_SUM,
    decumulation: ORDER,
    salaries: [[2030, 90000]],
  };
  const duplicate = async () =>
    (await t.caller.retirement.retirementProfiles.duplicate({
      sourceProfileId: base,
      name: "Early",
    }))!.id;
  const events = () =>
    t.caller.retirement.projectionOverrides.get({ overrideType: "brokerage" });

  it("a duplicate starts with its source's, and an edit to either leaves the other's", async () => {
    const early = await duplicate();
    expect(await changesOf(early)).toEqual(AS_SAVED);

    const { projectionOverrides, retirementSalaryOverrides } =
      t.caller.retirement;
    await projectionOverrides.clear({
      overrideType: "accumulation",
      profileId: early,
    });
    await retirementSalaryOverrides.create({
      profileId: early,
      personId,
      projectionYear: 2035,
      overrideSalary: "95000",
    });
    expect(await changesOf(base)).toEqual(AS_SAVED);
    expect(await changesOf(early)).toEqual({
      accumulation: [],
      decumulation: ORDER,
      salaries: [
        [2030, 90000],
        [2035, 95000],
      ],
    });
  });

  it("deleting a profile deletes its own, and leaves the others' and the Brokerage events", async () => {
    const early = await duplicate();
    await t.caller.retirement.retirementProfiles.delete({ id: early });
    expect(await changesOf(base)).toEqual(AS_SAVED);
    expect(await events()).toEqual(EVENT);
    const owners = (rows: { profileId: number | null }[]) => [
      ...new Set(rows.map((r) => r.profileId)),
    ];
    expect(
      owners(t.db.select().from(schema.retirementSalaryOverrides).all()),
    ).toEqual([base]);
    expect(
      owners(t.db.select().from(schema.projectionOverrides).all()).toSorted(),
    ).toEqual([base, null].toSorted());
  });

  it("a second change for the same person and year on one profile is refused, not on another", async () => {
    const early = await duplicate();
    const change = {
      personId,
      projectionYear: 2040,
      overrideSalary: "99000",
    };
    const { create } = t.caller.retirement.retirementSalaryOverrides;
    await create({ ...change, profileId: base });
    await create({ ...change, profileId: early });
    await expect(create({ ...change, profileId: base })).rejects.toThrow();
  });
});
