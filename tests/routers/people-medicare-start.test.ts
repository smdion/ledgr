/**
 * people.create and people.update store the month each person's Medicare
 * starts: none unless the save gives one, an edit that leaves it out keeps
 * what's stored, and null clears it.
 */
import "./setup-mocks";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createTestCallerFor } from "./setup";
import { peopleProcedures } from "@/server/routers/people";

const createTestCaller = createTestCallerFor({ ...peopleProcedures });

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

describe("people: when Medicare starts", () => {
  let t: Ctx;
  const alex = { name: "Alex", dateOfBirth: "1961-05-20", isPrimaryUser: true };

  const stored = async () =>
    (await t.caller.people.list()).map((p) => p.medicareStart);

  beforeEach(async () => {
    t = await createTestCaller();
  });
  afterEach(() => t.cleanup());

  it("a new person has none unless the save gives one", async () => {
    await t.caller.people.create(alex);
    await t.caller.people.create({
      name: "Sam",
      dateOfBirth: "1960-03-10",
      medicareStart: "2026-04",
    });
    expect(await stored()).toEqual([null, "2026-04"]);
  });

  it("an edit sets a month, keeps it when left out, and clears it", async () => {
    const { id } = await t.caller.people.create(alex);
    await t.caller.people.update({ id, ...alex, medicareStart: "2027-01" });
    expect(await stored()).toEqual(["2027-01"]);
    await t.caller.people.update({ id, ...alex });
    expect(await stored()).toEqual(["2027-01"]);
    await t.caller.people.update({ id, ...alex, medicareStart: null });
    expect(await stored()).toEqual([null]);
  });

  it("refuses what isn't a month", async () => {
    for (const medicareStart of ["2026-13", "2026-05-01", "never", ""])
      await expect(
        t.caller.people.create({ ...alex, medicareStart }),
      ).rejects.toThrow();
    expect(await stored()).toEqual([]);
  });
});
