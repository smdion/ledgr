/**
 * Tax limits router tests: a tax year is added whole and deleted whole, and each figure in it
 * is edited in place.
 *
 * Each test uses its own createTestCaller() to get a fresh isolated DB,
 * avoiding conflicts with pre-seeded migration data.
 */
import "./setup-mocks";
import { vi, describe, it, expect } from "vitest";
import { createTestCallerFor, viewerSession } from "./setup";
import { readTaxData } from "../helpers/tax-data";
import { withCaller } from "../helpers/with-caller";
import { and, eq } from "drizzle-orm";
import {
  applyReferenceData,
  reconcileTaxDataFiles,
} from "@/lib/db/migrate/reference-data";
import * as schema from "@/lib/db/schema-sqlite";
import { settingsRouter } from "@/server/routers/settings";

const createTestCaller = createTestCallerFor({
  settings: settingsRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
type Caller = Ctx["caller"];

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const limitRow = async (caller: Caller, taxYear: number, limitType: string) =>
  (await caller.settings.contributionLimits.list()).find(
    (r) => r.taxYear === taxYear && r.limitType === limitType,
  )!;
const withholdingRow = async (
  caller: Caller,
  taxYear: number,
  filingStatus: string,
) =>
  (await caller.settings.taxBrackets.list()).find(
    (r) =>
      r.taxYear === taxYear && r.filingStatus === filingStatus && !r.w4Checkbox,
  )!;

/** Every yearly table's rows for a year. */
const yearRows = async (caller: Caller, taxYear: number) => {
  const { contributionLimits, taxBrackets, ltcgBrackets, irmaaBrackets } =
    caller.settings;
  const lists = await Promise.all([
    contributionLimits.list(),
    taxBrackets.list(),
    ltcgBrackets.list(),
    irmaaBrackets.list(),
  ]);
  return lists.map(
    (rows) =>
      (rows as { taxYear: number }[]).filter((r) => r.taxYear === taxYear)
        .length,
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// A TAX YEAR, WHOLE
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.taxData — a tax year is whole", () => {
  it("Add year copies every figure forward as carried, listed to confirm", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      // Copied from the newest shipped year.
      const file = readTaxData();
      const newest = Math.max(...Object.keys(file.years).map(Number));
      await caller.settings.taxData.addYear({ year: 2031 });
      expect(await yearRows(caller, 2031)).toEqual(
        await yearRows(caller, newest),
      );
      const ira = await limitRow(caller, 2031, "ira_limit");
      expect(ira).toMatchObject({ origin: "carried", confirmedAt: null });
      expect(Number(ira.value)).toBe(
        file.years[String(newest)]!.limits.ira_limit!.value,
      );

      const status = await caller.settings.taxData.getStatus();
      expect(status.carriedRows.length).toBeGreaterThan(30);
      expect(status.needsAttention).toBe(true);
      // Running it again changes nothing: the year is whole.
      const before = await yearRows(caller, 2031);
      await caller.settings.taxData.addYear({ year: 2031 });
      expect(await yearRows(caller, 2031)).toEqual(before);

      // Confirming takes a figure off the list; it stays carried.
      await caller.settings.taxData.confirm({
        table: "contribution_limits",
        id: ira.id,
      });
      const after = await caller.settings.taxData.getStatus();
      expect(after.carriedRows.length).toBe(status.carriedRows.length - 1);
      expect(await limitRow(caller, 2031, "ira_limit")).toMatchObject({
        origin: "carried",
      });
    });
  });

  it("Add year completes a year stored in part, keeping what was typed", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      db.insert(schema.contributionLimits)
        .values({ taxYear: 2031, limitType: "ira_limit", value: "9100" })
        .run();
      await caller.settings.taxData.addYear({ year: 2031 });
      expect(Number((await limitRow(caller, 2031, "ira_limit")).value)).toBe(
        9100,
      );
      expect(await yearRows(caller, 2031)).toEqual(
        await yearRows(caller, 2026),
      );
    });
  });

  it("Add year leaves a limit Ledgr doesn't know behind", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      db.insert(schema.contributionLimits)
        .values({ taxYear: 2026, limitType: "household_own_cap", value: "1" })
        .run();
      await caller.settings.taxData.addYear({ year: 2031 });
      expect(await limitRow(caller, 2031, "household_own_cap")).toBeUndefined();
    });
  });

  it("Add year is refused, and copies nothing, when a figure would still be missing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      db.delete(schema.contributionLimits)
        .where(eq(schema.contributionLimits.limitType, "ira_limit"))
        .run();
      await expect(
        caller.settings.taxData.addYear({ year: 2031 }),
      ).rejects.toThrow(
        'The 2031 tax data would be missing "IRA: Annual limit". A tax year is saved whole, or not at all.',
      );
      expect(await yearRows(caller, 2031)).toEqual([0, 0, 0, 0]);
    });
  });

  it("deleting one figure is refused, naming it, and the year keeps it", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await caller.settings.taxData.addYear({ year: 2031 });
      const { id } = await limitRow(caller, 2031, "ira_limit");
      await expect(
        caller.settings.contributionLimits.delete({ id }),
      ).rejects.toThrow(
        'The 2031 tax data would be missing "IRA: Annual limit". A tax year is saved whole, or not at all.',
      );
      expect((await limitRow(caller, 2031, "ira_limit")).id).toBe(id);
    });
  });

  it("a limit Ledgr doesn't know can be deleted: its year stays whole", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      db.insert(schema.contributionLimits)
        .values({ taxYear: 2026, limitType: "household_own_cap", value: "1" })
        .run();
      const { id } = await limitRow(caller, 2026, "household_own_cap");
      await caller.settings.contributionLimits.delete({ id });
      expect(await limitRow(caller, 2026, "household_own_cap")).toBeUndefined();
    });
  });

  it("deletes a year whole, and only that year", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const shipped = await yearRows(caller, 2026);
      await caller.settings.taxData.addYear({ year: 2031 });
      await caller.settings.taxData.deleteYear({ year: 2031 });
      expect(await yearRows(caller, 2031)).toEqual([0, 0, 0, 0]);
      expect(await yearRows(caller, 2026)).toEqual(shipped);
    });
  });

  it("refuses to delete a year Ledgr ships", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const before = await yearRows(caller, 2026);
      await expect(
        caller.settings.taxData.deleteYear({ year: 2026 }),
      ).rejects.toThrow(
        "The 2026 tax data comes with Ledgr, so it can't be deleted.",
      );
      expect(await yearRows(caller, 2026)).toEqual(before);
    });
  });

  it("only an admin adds or deletes a year", async () => {
    const { caller, cleanup } = await createTestCaller(viewerSession);
    try {
      for (const save of [
        caller.settings.taxData.addYear({ year: 2031 }),
        caller.settings.taxData.deleteYear({ year: 2031 }),
      ])
        await expect(save).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      cleanup();
    }
  });

  it("refuses a year before 2000", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.settings.taxData.addYear({ year: 1999 }),
      ).rejects.toThrow();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CONTRIBUTION LIMITS
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.contributionLimits", () => {
  it("list returns the seeded reference rows, each with the value Ledgr ships", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      // The test DB carries tax-data/us-federal/ (every shipped year).
      expect(await limitRow(caller, 2026, "ira_limit")).toMatchObject({
        shippedValue: 7500,
      });
    });
  });

  it("update changes the value and notes", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const { id } = await limitRow(caller, 2026, "hsa_individual_limit");
      const updated = await caller.settings.contributionLimits.update({
        id,
        value: "8550",
        notes: "Typed",
      });
      expect(updated).toMatchObject({ value: "8550", notes: "Typed" });
    });
  });

  it("refuses a limit below zero, or one that isn't a number", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const { id } = await limitRow(caller, 2026, "fica_ss_rate");
      const save = (value: string) =>
        caller.settings.contributionLimits.update({ id, value });
      await expect(save("-0.062")).rejects.toThrow("Must be zero or more");
      await expect(save("abc")).rejects.toThrow();
    });
  });

  it("refuses a value its column can't hold, on both databases, and keeps the largest it can", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const { id } = await limitRow(caller, 2026, "ira_limit");
      const save = (value: string) =>
        caller.settings.contributionLimits.update({ id, value });
      // value is numeric(14,6): eight digits before the point.
      expect((await save("99999999.999999")).value).toBe("99999999.999999");
      for (const value of ["100000000", "-100000000", "1e9"])
        await expect(save(value)).rejects.toThrow(
          /at most 8 digits before the decimal point/,
        );
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// TAX BRACKETS
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.taxBrackets", () => {
  it("update changes the brackets data", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const { id } = await withholdingRow(caller, 2026, "HOH");
      const brackets = [
        { threshold: 0, baseWithholding: 0, rate: 0.1 },
        { threshold: 50000, baseWithholding: 5000, rate: 0.22 },
      ];
      await caller.settings.taxBrackets.update({ id, brackets });
      expect((await withholdingRow(caller, 2026, "HOH")).brackets).toEqual(
        brackets,
      );
    });
  });

  it.each([
    ["rate", { threshold: 0, baseWithholding: 0, rate: -0.1 }],
    ["threshold", { threshold: -1, baseWithholding: 0, rate: 0.1 }],
    ["base withholding", { threshold: 0, baseWithholding: -5, rate: 0.1 }],
  ])(
    "refuses a row whose %s is below 0, and saves nothing",
    async (field, row) => {
      await withCaller(createTestCaller, async ({ caller }) => {
        const before = await caller.settings.taxBrackets.list();
        const { id } = await withholdingRow(caller, 2026, "Single");
        await expect(
          caller.settings.taxBrackets.update({ id, brackets: [row] }),
        ).rejects.toThrow(`A withholding table's ${field} can't be below 0.`);
        expect(await caller.settings.taxBrackets.list()).toEqual(before);
      });
    },
  );

  it("saves a table whose rows don't continue, with a warning naming the row", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const { id } = await withholdingRow(caller, 2026, "MFJ");
      const brackets = [
        { threshold: 0, baseWithholding: 0, rate: 0.1 },
        { threshold: 50000, baseWithholding: 4000, rate: 0.22 },
      ];
      const saved = await caller.settings.taxBrackets.update({ id, brackets });
      expect(saved.brackets).toEqual(brackets);
      expect(saved.warning).toMatch(
        /^The Married filing jointly table doesn't continue at \$50,000\.00/,
      );
      const fixed = await caller.settings.taxBrackets.update({
        id,
        brackets: [brackets[0]!, { ...brackets[1]!, baseWithholding: 5000 }],
      });
      expect(fixed.warning).toBeNull();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LTCG AND IRMAA BRACKETS
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.ltcgBrackets and settings.irmaaBrackets", () => {
  it("update changes the capital gains table", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const find = async () =>
        (await caller.settings.ltcgBrackets.list()).find(
          (r) => r.taxYear === 2026 && r.filingStatus === "Single",
        )!;
      const { id } = await find();
      const brackets = [
        { threshold: 0, rate: 0 },
        { threshold: 50000, rate: 0.15 },
        { threshold: null, rate: 0.2 },
      ];
      await caller.settings.ltcgBrackets.update({ id, brackets });
      expect((await find()).brackets).toEqual(brackets);
    });
  });

  it("update changes the IRMAA table", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const find = async () =>
        (await caller.settings.irmaaBrackets.list()).find(
          (r) => r.taxYear === 2026 && r.filingStatus === "Single",
        )!;
      const { id } = await find();
      const brackets = [
        { magiThreshold: 0, annualSurcharge: 0 },
        { magiThreshold: 103000, annualSurcharge: 1046 },
      ];
      await caller.settings.irmaaBrackets.update({ id, brackets });
      expect((await find()).brackets).toEqual(brackets);
    });
  });

  it("an emptied table is refused: its year would lack it", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const { taxBrackets, ltcgBrackets, irmaaBrackets } = caller.settings;
      for (const table of [taxBrackets, ltcgBrackets, irmaaBrackets]) {
        const [row] = await table.list();
        await expect(
          table.update({ id: row!.id, brackets: [] }),
        ).rejects.toThrow();
      }
    });
  });
});

// Where a figure came from: an edit makes it the household's only when the
// value changes; a shipped figure is reset, never deleted.
describe("settings.contributionLimits — provenance", () => {
  const ira2026 = (caller: Caller) => limitRow(caller, 2026, "ira_limit");

  it("saving a shipped figure unchanged keeps it shipped (just confirmed)", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const row = await ira2026(caller);
      expect(row.origin).toBe("seed");
      await caller.settings.contributionLimits.update({
        id: row.id,
        value: "7500.00",
        notes: row.notes,
      });
      const after = await ira2026(caller);
      expect(after.origin).toBe("seed");
      expect(after.confirmedAt).not.toBeNull();
    });
  });

  it("changing it makes it the household's; Reset to default puts the shipped value back", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const row = await ira2026(caller);
      await caller.settings.contributionLimits.update({
        id: row.id,
        value: "9000",
        notes: row.notes,
      });
      expect(await ira2026(caller)).toMatchObject({ origin: "user" });
      await caller.settings.contributionLimits.resetToShipped({ id: row.id });
      const reset = await ira2026(caller);
      expect(reset.origin).toBe("seed");
      expect(Number(reset.value)).toBe(7500);
    });
  });

  it("after an approved community update: it's what Ledgr ships, Reset returns to it, and a restore re-applies it", async () => {
    await withCaller(createTestCaller, async ({ caller, db, rawDb }) => {
      const update = readTaxData();
      update.dataVersion += 1;
      update.years["2026"]!.limits.ira_limit!.value = 7600;
      db.insert(schema.taxDataUpdates)
        .values({
          dataVersion: update.dataVersion,
          fileText: JSON.stringify(update),
          signature: "[]",
          status: "applied",
        })
        .run();
      await applyReferenceData(rawDb);
      expect(await ira2026(caller)).toMatchObject({
        origin: "community",
        shippedValue: 7600,
      });

      const row = await ira2026(caller);
      await caller.settings.contributionLimits.update({
        id: row.id,
        value: "9000",
        notes: row.notes,
      });
      await caller.settings.contributionLimits.resetToShipped({ id: row.id });
      expect(Number((await ira2026(caller)).value)).toBe(7600);

      // A restore that brings back the old shipped value: re-applied.
      db.update(schema.contributionLimits)
        .set({ value: "7500", origin: "seed", sourceVersion: 0 })
        .where(
          and(
            eq(schema.contributionLimits.taxYear, 2026),
            eq(schema.contributionLimits.limitType, "ira_limit"),
          ),
        )
        .run();
      await applyReferenceData(rawDb);
      expect(Number((await ira2026(caller)).value)).toBe(7600);
    });
  });

  it("applying the tax data is one transaction: a failure in the update undoes the shipped pass", async () => {
    await withCaller(createTestCaller, async ({ caller, db, rawDb }) => {
      const row = await ira2026(caller);
      db.update(schema.contributionLimits)
        .set({ value: "7000", origin: "seed", sourceVersion: 0 })
        .where(eq(schema.contributionLimits.id, row.id))
        .run();
      const bad = readTaxData();
      bad.formatVersion = 99; // the community pass throws before writing
      await expect(
        reconcileTaxDataFiles(rawDb, [
          { file: readTaxData(), mode: "seed" },
          { file: bad, mode: "community" },
        ]),
      ).rejects.toThrow(/format 99/);
      // The shipped pass's correction (7000 → 7500) was rolled back.
      expect(Number((await ira2026(caller)).value)).toBe(7000);
    });
  });

  it("a shipped figure can't be deleted", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const row = await ira2026(caller);
      await expect(
        caller.settings.contributionLimits.delete({ id: row.id }),
      ).rejects.toThrow(/Reset to default/);
      expect((await ira2026(caller)).id).toBe(row.id);
    });
  });
});
