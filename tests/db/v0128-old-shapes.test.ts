/**
 * The old-shapes tag (v0128-old-shapes.ts) as the restore step runs it. The real migrator runs the
 * same rows on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { TAX_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";
import { accountCategoryEnum } from "@/lib/config/account-types";
import {
  OLD_SHAPES_CONVERTERS,
  OLD_SHAPES_TAG,
} from "@/lib/db/migrate/v0128-old-shapes";
import {
  KEPT_LIMITS_KEY,
  UNUSED_LIMITS_CONVERTER,
  USED_LIMIT_TYPES,
} from "@/lib/db/migrate/v0128-unused-limits";
import { WHOLE_SPLITS_CONVERTER } from "@/lib/db/migrate/v0128-whole-splits";
import { MIGRATION_CONVERTERS } from "@/lib/db/migrate/migration-converters";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { BASIS_BELOW_ZERO_CONVERTER } from "@/lib/db/migrate/v0128-basis-below-zero";
import { readStoredRothBasis } from "@/lib/pure/accounts/stored-roth-basis";
import { lumpSumTargetOf } from "@/lib/pure/engine/lump-sum-targets";
import {
  lumpSumSchema,
  storedWithdrawalSplitsSchema,
} from "@/lib/pure/engine/types/overrides.schema";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import {
  AFTER,
  asText,
  BASIS,
  BASIS_ROWS,
  basisShown,
  BEFORE,
  LUMP_SUMS,
  shown,
  SPLITS,
  TAG,
} from "./old-shapes-cases";

const CONVERTERS = OLD_SHAPES_CONVERTERS[OLD_SHAPES_TAG];

describe("the old-shapes tag", () => {
  it("is in both journals, with its converters", () => {
    expect(OLD_SHAPES_TAG).toBe(TAG);
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTERS);
  });

  it.each([
    ["values", () => structuredClone(BEFORE)],
    ["text", asText],
  ] as const)(
    "each old shape becomes today's, what can't be read stays, and a replay writes nothing (JSON as %s)",
    (_, backup) => {
      expect(shown(expectRestoreReplaySafe(CONVERTERS, backup()))).toEqual(
        AFTER,
      );
    },
  );

  it.each([
    ["postgres", () => structuredClone(BEFORE)],
    ["sqlite", asText],
  ] as const)(
    "a %s backup from this very version converts the same: by shape, never by version",
    (dialect, backup) => {
      const { tables } = transformFromSource(
        backup(),
        {
          from: pgJournal.entries.at(-1)!.tag,
          to: pgJournal.entries.at(-1)!.tag,
        },
        dialect,
        "2026-12-30T12:00:00.000Z",
      );
      expect(shown(tables)).toEqual(AFTER);
    },
  );
});

describe("a saved lump sum", () => {
  const part = (
    category: IndividualAccountInput["category"],
    taxType: IndividualAccountInput["taxType"],
    performanceAccountId: number,
    ownerPersonId: number | undefined,
    name: string,
  ): IndividualAccountInput => ({
    name,
    category,
    taxType,
    performanceAccountId,
    startingBalance: 1000,
    ...(ownerPersonId === undefined
      ? {}
      : { ownerPersonId, ownerName: "Example Person" }),
  });
  const PARTS = [
    part("401k", "preTax", 201, 701, "Example 401k"),
    part("401k", "taxFree", 201, 701, "Example 401k"),
    part("ira", "taxFree", 203, 701, "Example IRA"),
    part("brokerage", "afterTax", 205, undefined, "Example Brokerage"),
  ];

  it.each(LUMP_SUMS)("lands where it did: %s", (_, stored, added) => {
    const read = (lumpSum: unknown) => lumpSumSchema.parse([lumpSum])![0]!;
    const target = (lumpSum: unknown) => lumpSumTargetOf(read(lumpSum), PARTS);
    expect(target({ ...stored, ...added })).toEqual(target(stored));
  });
});

describe("saved withdrawal splits", () => {
  it.each(SPLITS)("%s", (_, stored, after) => {
    for (const saved of [stored, JSON.stringify(stored)]) {
      const tables = expectRestoreReplaySafe(WHOLE_SPLITS_CONVERTER, {
        retirement_settings: [
          { id: 1, withdrawal_splits: structuredClone(saved) },
        ],
      });
      const [row] = tables["retirement_settings"] as {
        withdrawal_splits: unknown;
      }[];
      const now = row!.withdrawal_splits;
      expect(typeof now === "string" ? JSON.parse(now) : now).toEqual(after);
    }
  });

  it("run a plan on the same shares as before", () => {
    // An account type this version doesn't know is dropped before the shape is read.
    const known = (splits: unknown) =>
      storedWithdrawalSplitsSchema.safeParse(
        Object.fromEntries(
          Object.entries(splits ?? {}).filter(([c]) =>
            accountCategoryEnum().some((k) => k === c),
          ),
        ),
      ).data;
    for (const [name, stored, after] of SPLITS)
      expect(known(after), name).toEqual(known(stored));
  });
});

describe("a saved Roth basis below zero", () => {
  const rows = () => structuredClone(BASIS_ROWS);

  it("becomes 0, with the old figure in the row's notes, and a replay writes nothing", () => {
    expect(
      basisShown(expectRestoreReplaySafe(BASIS_BELOW_ZERO_CONVERTER, rows())),
    ).toEqual(BASIS.map(([, , after]) => after));
  });

  it("counts for what it did", () => {
    const read = (contributionBasis: number, conversionBasis: number) => {
      const { belowZero: _, ...counted } = readStoredRothBasis<{
        contributionBasis: number;
        conversionBasis: number;
        belowZero?: unknown;
      }>({ contributionBasis, conversionBasis });
      return counted;
    };
    for (const [name, [contribution, conversion], after] of BASIS)
      expect(read(after[0], after[1]), name).toEqual(
        read(Number(contribution), Number(conversion)),
      );
  });

  it("is named in the log by its row", () => {
    expect(BASIS_BELOW_ZERO_CONVERTER.convert(rows()).notes).toEqual([
      "2 saved Roth basis rows below zero set to 0",
      "enter the real Roth basis for these on Performance or Tax Buckets: account_basis 951, 952",
    ]);
  });
});

describe("the yearly limits Ledgr doesn't use", () => {
  it("are those outside every limit it knows", () => {
    expect([...USED_LIMIT_TYPES].sort()).toEqual(
      TAX_LIMIT_KEYS.map((k) => k.key).sort(),
    );
  });

  it("join the ones an earlier run kept", () => {
    const { updates, inserts } = UNUSED_LIMITS_CONVERTER.convert({
      ...BEFORE,
      app_settings: [
        { id: 5, key: KEPT_LIMITS_KEY, value: '[{"limitType":"example"}]' },
      ],
    });
    expect(inserts).toEqual([]);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ table: "app_settings", id: 5 });
    expect(updates[0]!.set["value"]).toHaveLength(3);
  });
});
