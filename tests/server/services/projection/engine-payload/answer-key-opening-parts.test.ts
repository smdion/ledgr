/**
 * Answer key, ENG-34: how stored accounts become the projection's starting
 * money. A snapshot is saved through the Net Worth writer
 * (`createPortfolioSnapshot`), then read by the server's payload build
 * (`buildEnginePayload`) on a seeded test database. Each case checks the
 * opening parts it sends the engine, to the cent.
 *
 * The rules, and where they come from:
 * - An account held in parts is handled per part: one part per owner and
 *   tax type, never pooled (DESIGN § Sub-accounts and SimpleFIN links, a
 *   joint IRA holding each person's money; owner rule).
 * - The account's parent category decides, not its type and not a row's
 *   stored copy (DESIGN § Account Categories: "its `parentCategory`, not its
 *   type, decides"; "A row's stored `parentCategory` is its account's").
 *   Money never crosses parent categories (owner rule).
 * - A closed account holds no money: a snapshot saved after it closed holds
 *   $0 for it, whatever was entered (docs/CHANGELOG-pre-0.8.md: a closed
 *   account's balance is zeroed once a new snapshot is saved).
 * - Basis is tracked per brokerage account at average cost (DESIGN § 3.
 *   Long-Term Goals (Brokerage)), so each part holds the account's basis in
 *   proportion to its money.
 *
 * The household is invented. Every figure below is an entered amount, or a
 * sum or share of entered amounts worked by hand.
 */
import "../../../../routers/setup-mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { and, eq } from "drizzle-orm";
import { createPortfolioSnapshot } from "@/server/services/net-worth/snapshot-write";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import type { Db } from "@/lib/db";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import { cents } from "../../../../fixtures/answer-key";
import {
  createTestCallerFor,
  seedPerformanceAccount,
} from "../../../../routers/setup";

// The test reads the database handles only, so it needs no routers.
const createTestCaller = createTestCallerFor({});

type SqliteDb = BetterSQLite3Database<typeof sqliteSchema>;
type Row = {
  taxType: "preTax" | "taxFree" | "afterTax";
  amount: string;
  ownerPersonId: number;
};

/** One invented person with their Retirement settings in the one profile. */
function addPerson(
  db: SqliteDb,
  profileId: number,
  name: string,
  dateOfBirth: string,
  primary: boolean,
): number {
  const { id } = db
    .insert(sqliteSchema.people)
    .values({ name, dateOfBirth, isPrimaryUser: primary })
    .returning({ id: sqliteSchema.people.id })
    .get();
  db.insert(sqliteSchema.retirementProfilePeople)
    .values({
      profileId,
      personId: id,
      retirementAge: 65,
      endAge: 95,
      socialSecurityMonthly: "0",
      ssStartAge: 67,
    })
    .run();
  db.insert(sqliteSchema.retirementSettings)
    .values({
      profileId,
      personId: id,
      returnAfterRetirement: "0.04",
      annualInflation: "0.03",
      filingStatus: "MFJ",
    })
    .run();
  return id;
}

let db: SqliteDb;
let appDb: Db;
let cleanup: () => void;
let alex: number;
let sam: number;
const ids = {
  ira: 0,
  retirementBrokerage: 0,
  portfolioBrokerage: 0,
  jointBrokerage: 0,
  closedBrokerage: 0,
};
let parts: IndividualAccountInput[];
let payload: NonNullable<Awaited<ReturnType<typeof buildEnginePayload>>>;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
  const ctx = await createTestCaller();
  db = ctx.db;
  appDb = ctx.rawDb;
  cleanup = ctx.cleanup;
  db.insert(sqliteSchema.returnRateTable)
    .values({ age: 0, rateOfReturn: "0.05" })
    .run();
  const profileId = db
    .insert(sqliteSchema.retirementProfiles)
    .values({ name: "Invented Plan" })
    .returning({ id: sqliteSchema.retirementProfiles.id })
    .get().id;
  db.insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: profileId })
    .run();
  alex = addPerson(db, profileId, "Alex", "1980-05-01", true);
  sam = addPerson(db, profileId, "Sam", "1982-09-01", false);

  const entered: Parameters<typeof createPortfolioSnapshot>[1]["accounts"] = [];
  const account = (
    key: keyof typeof ids,
    a: {
      accountType: "ira" | "brokerage";
      institution: string;
      parentCategory: "Retirement" | "Portfolio";
      ownerPersonId: number | null;
      costBasis?: string;
      isActive?: boolean;
    },
    rows: Row[],
  ) => {
    ids[key] = seedPerformanceAccount(db, {
      ...a,
      accountLabel: `${a.institution} ${a.accountType}`,
      ownershipType: a.ownerPersonId == null ? "joint" : "individual",
    });
    for (const r of rows)
      entered.push({
        ...r,
        institution: a.institution,
        accountType: a.accountType,
        performanceAccountId: ids[key],
      });
  };

  // One joint IRA in three parts: Alex's Traditional, Alex's Roth, Sam's Roth.
  account(
    "ira",
    {
      accountType: "ira",
      institution: "Vanguard",
      parentCategory: "Retirement",
      ownerPersonId: null,
    },
    [
      { taxType: "preTax", amount: "40000.10", ownerPersonId: alex },
      { taxType: "taxFree", amount: "12345.67", ownerPersonId: alex },
      { taxType: "taxFree", amount: "8000.25", ownerPersonId: sam },
    ],
  );
  // Two brokerages of Alex's, one under each parent.
  account(
    "retirementBrokerage",
    {
      accountType: "brokerage",
      institution: "Fidelity",
      parentCategory: "Retirement",
      ownerPersonId: alex,
      costBasis: "20000",
    },
    [{ taxType: "afterTax", amount: "30000.00", ownerPersonId: alex }],
  );
  account(
    "portfolioBrokerage",
    {
      accountType: "brokerage",
      institution: "Schwab",
      parentCategory: "Portfolio",
      ownerPersonId: alex,
      costBasis: "9000",
    },
    [{ taxType: "afterTax", amount: "15500.50", ownerPersonId: alex }],
  );
  // A joint Portfolio brokerage in two parts, one per owner.
  account(
    "jointBrokerage",
    {
      accountType: "brokerage",
      institution: "Ridgeway",
      parentCategory: "Portfolio",
      ownerPersonId: null,
      costBasis: "1500",
    },
    [
      { taxType: "afterTax", amount: "1000.00", ownerPersonId: alex },
      { taxType: "afterTax", amount: "2000.00", ownerPersonId: sam },
    ],
  );
  // Sam's closed brokerage, entered at its last known 5,000; its old cost
  // basis is still stored.
  account(
    "closedBrokerage",
    {
      accountType: "brokerage",
      institution: "Northwind",
      parentCategory: "Portfolio",
      ownerPersonId: sam,
      costBasis: "5000",
      isActive: false,
    },
    [{ taxType: "afterTax", amount: "5000.00", ownerPersonId: sam }],
  );
  await createPortfolioSnapshot(
    { db: appDb, scope: { today: "2026-01-01" } },
    { snapshotDate: "2026-01-01", accounts: entered },
  );
  // A row stored with another parent than its account's (as an older
  // install can hold): Alex's part of the joint brokerage says Retirement.
  db.update(sqliteSchema.portfolioAccounts)
    .set({ parentCategory: "Retirement" })
    .where(
      and(
        eq(
          sqliteSchema.portfolioAccounts.performanceAccountId,
          ids.jointBrokerage,
        ),
        eq(sqliteSchema.portfolioAccounts.ownerPersonId, alex),
      ),
    )
    .run();

  const data = await fetchRetirementData(appDb, {});
  payload = (await buildEnginePayload(appDb, data, { asOf: new Date() }))!;
  parts = payload.baseEngineInput.individualAccounts;
});

afterAll(() => {
  cleanup();
  vi.useRealTimers();
});

/** The opening parts of one account, by owner and tax type. */
function partsOf(performanceAccountId: number) {
  return parts
    .filter((p) => p.performanceAccountId === performanceAccountId)
    .map((p) => ({
      owner: p.ownerPersonId,
      taxType: p.taxType,
      parent: p.parentCategory,
      balance: p.startingBalance,
      basis: p.startingBasis ?? 0,
    }))
    .sort(
      (a, b) =>
        (a.owner ?? 0) - (b.owner ?? 0) || a.taxType.localeCompare(b.taxType),
    );
}

describe("answer key: stored accounts as the projection's starting money (ENG-34)", () => {
  it("payload/ENG-34-parts [ENG-34] a joint IRA in three parts opens as three parts, each its own owner's and tax type's", () => {
    expect(partsOf(ids.ira)).toEqual([
      {
        owner: alex,
        taxType: "preTax",
        parent: "Retirement",
        balance: 40_000.1,
        basis: 0,
      },
      {
        owner: alex,
        taxType: "taxFree",
        parent: "Retirement",
        balance: 12_345.67,
        basis: 0,
      },
      {
        owner: sam,
        taxType: "taxFree",
        parent: "Retirement",
        balance: 8_000.25,
        basis: 0,
      },
    ]);
  });

  it("payload/ENG-34-two-parents [ENG-34] two brokerages of one owner, one per parent, open as two parts that each keep their parent", () => {
    expect([
      ...partsOf(ids.retirementBrokerage),
      ...partsOf(ids.portfolioBrokerage),
    ]).toEqual([
      {
        owner: alex,
        taxType: "afterTax",
        parent: "Retirement",
        balance: 30_000,
        basis: 20_000,
      },
      {
        owner: alex,
        taxType: "afterTax",
        parent: "Portfolio",
        balance: 15_500.5,
        basis: 9_000,
      },
    ]);
  });

  it("payload/ENG-34-row-parent [ENG-34] a Portfolio account's parts open under Portfolio, whatever parent a row stores; basis shared 1,000 : 2,000", () => {
    expect(partsOf(ids.jointBrokerage)).toEqual([
      {
        owner: alex,
        taxType: "afterTax",
        parent: "Portfolio",
        balance: 1_000,
        basis: 500,
      },
      {
        owner: sam,
        taxType: "afterTax",
        parent: "Portfolio",
        balance: 2_000,
        basis: 1_000,
      },
    ]);
  });

  it("payload/ENG-34-closed [ENG-34] a closed account entered at 5,000 in a new snapshot opens with no money and no basis", () => {
    const closed = partsOf(ids.closedBrokerage);
    expect(closed).toHaveLength(1);
    cents(
      {
        balance: closed.reduce((s, p) => s + p.balance, 0),
        basis: closed.reduce((s, p) => s + p.basis, 0),
      },
      { balance: 0, basis: 0 },
    );
  });

  it("payload/ENG-34-by-parent [ENG-34] the opening money by parent: Retirement 90,346.02, Portfolio 18,500.50, nothing else", () => {
    const retirement = payload.portfolioByTaxTypeByParentCat.Retirement!;
    const portfolio = payload.portfolioByTaxTypeByParentCat.Portfolio!;
    cents(
      {
        retirementPreTax: retirement.preTax,
        // 12,345.67 + 8,000.25
        retirementTaxFree: retirement.taxFree,
        retirementAfterTax: retirement.afterTax,
        retirementBasis: retirement.afterTaxBasis ?? 0,
        portfolioPreTax: portfolio.preTax,
        portfolioTaxFree: portfolio.taxFree,
        // 15,500.50 + 1,000 + 2,000 + 0
        portfolioAfterTax: portfolio.afterTax,
        // 9,000 + 500 + 1,000
        portfolioBasis: portfolio.afterTaxBasis ?? 0,
        total: payload.portfolioTotal,
        heldParts: parts.length,
      },
      {
        retirementPreTax: 40_000.1,
        retirementTaxFree: 20_345.92,
        retirementAfterTax: 30_000,
        retirementBasis: 20_000,
        portfolioPreTax: 0,
        portfolioTaxFree: 0,
        portfolioAfterTax: 18_500.5,
        portfolioBasis: 10_500,
        total: 108_846.52,
        // 3 IRA parts, 1 + 1 brokerage, 2 joint brokerage parts, 1 closed
        heldParts: 8,
      },
    );
    expect(Object.keys(payload.portfolioByTaxTypeByParentCat).sort()).toEqual([
      "Portfolio",
      "Retirement",
    ]);
  });
});
