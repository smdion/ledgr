/**
 * Answer key, household: what a fund that holds other funds holds (HH-51).
 *
 * The rule: a holding that is a fund counts as what that fund's own Form
 * N-PORT lists, times the holding's percent of net assets. A part that can't
 * be read is unknown: `coverage` is the known share of the long holdings, and
 * the buckets are shares of the known part. Form N-PORT, Part C: C.1.a name
 * of issuer, C.1.b LEI, C.1.c title of issue, C.2.c percent of net assets,
 * C.3 long or short, C.4 asset and issuer type, C.5 country.
 *
 * Every figure is worked by hand beside its case. Funds, LEIs and percents
 * are invented.
 */
import "../../../helpers/setup-mocks";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTestDb, type TestDbContext } from "../../../helpers/db-harness";
import { cents } from "../../../fixtures/answer-key";

type Holding = {
  name: string;
  title: string | null;
  lei: string | null;
  pctVal: number;
  assetCat: string;
  invCountry: string;
  payoffProfile: string;
  issuerCat: string;
};
type Fund = {
  /** The name SEC's registry lists; its ticker is the fund's key. */
  name: string;
  trustLei: string;
  period?: string;
  /** Absent: the fund has filed no N-PORT. */
  holdings?: Holding[];
};

const sec = vi.hoisted(() => ({
  funds: {} as Record<string, unknown>,
  failing: new Set<string>(),
  failingHeaders: new Set<string>(),
  read: [] as string[],
}));

const base = {
  title: null,
  lei: null,
  invCountry: "US",
  payoffProfile: "Long",
  issuerCat: "CORP",
};
const stock = (pctVal: number, invCountry = "US"): Holding => ({
  ...base,
  name: "Example Stock Corp",
  assetCat: "EC",
  pctVal,
  invCountry,
});
const bond = (pctVal: number, invCountry = "US"): Holding => ({
  ...stock(pctVal, invCountry),
  name: "Example Bond Issuer",
  assetCat: "DBT",
});
/** A fund holding, tagged as SEC filers tag one: "equity, US, registered fund". */
const fund = (
  pctVal: number,
  name: string,
  lei: string | null,
  title: string | null = null,
): Holding => ({
  ...stock(pctVal),
  name,
  lei,
  title,
  issuerCat: "RF",
});
const seriesLei = (key: string) => `LEI-${key}`;

const FUNDS: Record<string, Fund> = {
  // Listed under its former name: its holders already print the new one.
  STOCK: {
    name: "Example Total Stock Market Index Fund",
    trustLei: "TRUST-A",
    holdings: [
      stock(90),
      stock(9, "GB"),
      { ...stock(1), name: "Example Liquidity Fund", assetCat: "STIV" },
    ],
  },
  // Close in name to STOCK, a different fund.
  WORLD: {
    name: "Example Total World Stock Market Index Fund",
    trustLei: "TRUST-A",
    holdings: [stock(100, "JP")],
  },
  BOND: {
    name: "Example Core Bond Central Fund",
    trustLei: "TRUST-B",
    holdings: [bond(80), bond(20, "DE")],
  },
  RENAMED: {
    name: "Example Target 2060 Fund",
    trustLei: "TRUST-C",
    holdings: [
      fund(
        60,
        "Example Meridian Total Stock Market Index Fund",
        seriesLei("STOCK"),
        "EX MER TSM-IP",
      ),
      stock(30, "FR"),
      { ...stock(10), assetCat: "STIV" },
    ],
  },
  TRUSTEE: {
    name: "Example Savings Fund",
    trustLei: "TRUST-B",
    holdings: [
      fund(50, "Example Trust B", "TRUST-B", "EXAMPLE CORE BOND CENTRAL FUND"),
      stock(50),
    ],
  },
  LOOSE: {
    name: "Example Loose Title Fund",
    trustLei: "TRUST-B",
    holdings: [
      fund(50, "Example Trust B", "TRUST-B", "Example Core Bond Central Fd Z"),
      stock(50),
    ],
  },
  IMPOSTOR: {
    name: "Example Impostor Holder Fund",
    trustLei: "TRUST-D",
    holdings: [
      fund(40, "Example Core Bond Central Fund", "LEI-ANOTHER"),
      stock(60),
    ],
  },
  NOLEI: {
    name: "Example No Identifier Fund",
    trustLei: "TRUST-D",
    holdings: [fund(40, "Example Core Bond Central Fund", null), stock(60)],
  },
  LOOPA: {
    name: "Example Loop Alpha Fund",
    trustLei: "TRUST-E",
    holdings: [
      fund(40, "Example Loop Beta Fund", seriesLei("LOOPB")),
      stock(60),
    ],
  },
  LOOPB: {
    name: "Example Loop Beta Fund",
    trustLei: "TRUST-E",
    holdings: [
      fund(50, "Example Loop Alpha Fund", seriesLei("LOOPA")),
      bond(50),
    ],
  },
  UNFILED: { name: "Example New Launch Fund", trustLei: "TRUST-F" },
  HOLDSNEW: {
    name: "Example Early Adopter Fund",
    trustLei: "TRUST-F",
    holdings: [
      fund(25, "Example New Launch Fund", seriesLei("UNFILED")),
      stock(75),
    ],
  },
  PARTIAL: {
    name: "Example Half Known Fund",
    trustLei: "TRUST-G",
    holdings: [
      stock(60, "JP"),
      fund(40, "Example Private Master Portfolio", null),
    ],
  },
  NESTED: {
    name: "Example Outer Fund",
    trustLei: "TRUST-G",
    holdings: [
      fund(50, "Example Half Known Fund", seriesLei("PARTIAL")),
      bond(50),
    ],
  },
  MONEY: {
    name: "Example Government Money Market Fund",
    trustLei: "TRUST-H",
  },
  CASHY: {
    name: "Example Futures Overlay Fund",
    trustLei: "TRUST-H",
    holdings: [
      {
        ...fund(5, "Example Government Money Market Fund", seriesLei("MONEY")),
        assetCat: "STIV",
      },
      { ...stock(1), name: "N/A", assetCat: "DE", payoffProfile: "N/A" },
      { ...stock(-0.5), name: "N/A", assetCat: "DIR", payoffProfile: "N/A" },
      { ...stock(-3), payoffProfile: "Short" },
      stock(94),
    ],
  },
  CLASSES: {
    name: "Example Two Class Holder Fund",
    trustLei: "TRUST-H",
    holdings: [
      fund(
        30,
        "Example Core Bond Central Fund",
        seriesLei("BOND"),
        "EX CORE BD-INST",
      ),
      fund(
        20,
        "Example Core Bond Central Fund",
        seriesLei("BOND"),
        "EX CORE BD-Z",
      ),
      stock(50),
    ],
  },
  SWAP: {
    name: "Example Swap Holder Fund",
    trustLei: "TRUST-H",
    holdings: [
      {
        ...fund(10, "Example Core Bond Central Fund", seriesLei("BOND")),
        assetCat: "DE",
        payoffProfile: "N/A",
      },
      stock(90),
    ],
  },
  // Prints WORLD's name with STOCK's LEI: the LEI says which fund it is.
  MISNAMED: {
    name: "Example Misprint Holder Fund",
    trustLei: "TRUST-H",
    holdings: [
      fund(
        40,
        "Example Total World Stock Market Index Fund",
        seriesLei("STOCK"),
      ),
      stock(60),
    ],
  },
  OLD: {
    name: "Example Liquidated Fund",
    trustLei: "TRUST-I",
    period: "2025-12-31",
    holdings: [bond(100)],
  },
  EARLIER: {
    name: "Example Other Quarter Fund",
    trustLei: "TRUST-I",
    period: "2026-04-30",
    holdings: [bond(100)],
  },
  DATES: {
    name: "Example Mixed Dates Fund",
    trustLei: "TRUST-I",
    holdings: [
      fund(20, "Example Liquidated Fund", seriesLei("OLD")),
      fund(30, "Example Other Quarter Fund", seriesLei("EARLIER")),
      stock(50),
    ],
  },
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((n) => [
      `CHAIN${n}`,
      {
        name: `Example Chain ${n} Fund`,
        trustLei: "TRUST-J",
        holdings:
          n === 6
            ? [bond(100)]
            : [
                fund(
                  50,
                  `Example Chain ${n + 1} Fund`,
                  seriesLei(`CHAIN${n + 1}`),
                ),
                stock(50),
              ],
      },
    ]),
  ),
};
sec.funds = FUNDS;

vi.mock("@/lib/sec/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/sec/client")>(
      "@/lib/sec/client",
    );
  const funds = () => sec.funds as Record<string, Fund>;
  const keyOf = (f: { accession: string }) => f.accession.replace("nport-", "");
  const header = (key: string) => ({
    seriesLei: `LEI-${key}`,
    registrantLei: funds()[key]!.trustLei,
    periodDate: funds()[key]!.period ?? "2026-09-30",
  });
  return {
    ...actual,
    fetchRegistry: vi.fn(async () =>
      Object.entries(funds()).map(([key, f]) => ({
        cik: "1",
        seriesId: key,
        seriesName: f.name,
        classId: `class-${key}`,
        ticker: key,
      })),
    ),
    fetchFundTickers: vi.fn(async () => new Map()),
    listFilings: vi.fn(async (_c: string, id: string, type: string) =>
      type === "NPORT-P" && funds()[id]?.holdings
        ? [
            {
              accession: `nport-${id}`,
              filingHref: `https://www.sec.gov/Archives/edgar/data/1/${id}/index.htm`,
              filingDate: "2026-11-27",
            },
          ]
        : [],
    ),
    fetchNportHeader: vi.fn(async (_c: string, f: { accession: string }) => {
      if (sec.failingHeaders.has(keyOf(f))) throw new Error("socket hang up");
      return header(keyOf(f));
    }),
    fetchNport: vi.fn(async (_c: string, f: { accession: string }) => {
      const key = keyOf(f);
      if (sec.failing.has(key)) throw new Error("socket hang up");
      sec.read.push(key);
      return { ...header(key), holdings: funds()[key]!.holdings! };
    }),
  };
});

import { saveSecConnection } from "@/lib/sec/connection";
import { syncSecurityFacts } from "@/server/services/investments/sec-facts";

describe("what a fund of funds holds", () => {
  let ctx: TestDbContext;
  const originalKey = process.env.ENCRYPTION_KEY;

  beforeAll(async () => {
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
    ctx = await createTestDb();
    await saveSecConnection(ctx.rawDb, "contact@example.com");
  });
  afterAll(() => {
    ctx.cleanup();
    if (originalKey === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = originalKey;
  });
  beforeEach(() => {
    ctx.db.delete(ctx.schema.securityFacts).run();
    ctx.db.delete(ctx.schema.securities).run();
    ctx.db.delete(ctx.schema.secFilingCache).run();
    sec.failing.clear();
    sec.failingHeaders.clear();
    sec.read = [];
  });

  /** The mix stored for each fund, read in the order given. */
  async function mixes(...tickers: string[]) {
    const s = ctx.schema.securities;
    for (const ticker of tickers)
      if (!ctx.db.select().from(s).where(eq(s.sourceSymbol, ticker)).get())
        ctx.db
          .insert(s)
          .values({
            name: ticker,
            kind: "mutual_fund",
            institution: "Example Bank",
            sourceDescription: ticker,
            sourceSymbol: ticker,
          })
          .run();
    const result = await syncSecurityFacts(ctx.rawDb, {
      force: true,
      now: new Date("2026-12-01T00:00:00Z"),
    });
    expect(result.errors).toEqual([]);
    return tickers.map((ticker) => {
      const fact = ctx.db
        .select()
        .from(ctx.schema.securityFacts)
        .where(eq(ctx.schema.securityFacts.secSeriesId, ticker))
        .get()!;
      return {
        usEquity: Number(fact.usEquityPct),
        intlEquity: Number(fact.intlEquityPct),
        usBond: Number(fact.usBondPct),
        intlBond: Number(fact.intlBondPct),
        cash: Number(fact.cashPct),
        other: Number(fact.otherPct),
        coverage: Number(fact.coverage),
      };
    });
  }
  const NOTHING = {
    usEquity: 0,
    intlEquity: 0,
    usBond: 0,
    intlBond: 0,
    cash: 0,
    other: 0,
  };
  const matches = (
    actual: Record<string, number> | undefined,
    expected: Partial<typeof NOTHING> & { coverage: number },
  ) => cents(actual!, { ...NOTHING, ...expected }, 0.000001);

  it("household/FF1 [HH-51] a held fund that changed its name: 60% of its 90/9/1, plus 30 and 10", async () => {
    // 60 × (0.90, 0.09, 0.01) = 54, 5.4, 0.6; intl 30 + 5.4; cash 10 + 0.6.
    const [mix] = await mixes("RENAMED");
    matches(mix, {
      usEquity: 0.54,
      intlEquity: 0.354,
      cash: 0.106,
      coverage: 1,
    });
  });

  it("household/FF2 [HH-51] a trust's name and LEI, the fund in the title: 50% of its 80/20", async () => {
    // 50 × (0.80, 0.20) = 40, 10; plus 50 stock.
    const [mix] = await mixes("TRUSTEE");
    matches(mix, { usEquity: 0.5, usBond: 0.4, intlBond: 0.1, coverage: 1 });
  });

  it("household/FF3 [HH-51] a trust's LEI with an inexact title names no fund: 50% unknown", async () => {
    const [mix] = await mixes("LOOSE");
    matches(mix, { usEquity: 1, coverage: 0.5 });
  });

  it("household/FF4 [HH-51] an LEI that is another fund's, or none, stays unknown, even when the namesake is cached", async () => {
    const [, impostor, noLei] = await mixes("BOND", "IMPOSTOR", "NOLEI");
    matches(impostor, { usEquity: 1, coverage: 0.6 });
    matches(noLei, { usEquity: 1, coverage: 0.6 });
  });

  it("household/FF5 [HH-51] funds that hold each other: the loop back is unknown, whichever is read first", async () => {
    // Alpha: Beta's own Alpha half is unknown, so 40 × 0.5 = 20 bond is known;
    // 60 + 20 = 80 known; 60/80, 20/80.
    const alpha = { usEquity: 0.75, usBond: 0.25, coverage: 0.8 };
    // Beta: 60% of Alpha is known, so 50 × 0.6 = 30 stock; 30 + 50 = 80 known.
    const beta = { usEquity: 0.375, usBond: 0.625, coverage: 0.8 };
    const [a, b] = await mixes("LOOPA", "LOOPB");
    matches(a, alpha);
    matches(b, beta);
  });

  it("household/FF6 [HH-51] a held fund that has filed nothing: its 25% is unknown, not spread", async () => {
    const [mix] = await mixes("HOLDSNEW");
    matches(mix, { usEquity: 1, coverage: 0.75 });
  });

  it("household/FF7 [HH-51] a held fund known in part: 50% × 0.6 known, the rest unknown", async () => {
    // 50 × 0.6 = 30 intl known, + 50 bond = 80 known: 30/80, 50/80.
    const [mix] = await mixes("NESTED");
    matches(mix, { intlEquity: 0.375, usBond: 0.625, coverage: 0.8 });
  });

  it("household/FF8 [HH-51] a money market fund is cash; a future counts its gain only; shorts and losses don't count", async () => {
    // Long: 5 cash + 1 future + 94 stock = 100.
    const [mix] = await mixes("CASHY");
    matches(mix, { usEquity: 0.94, cash: 0.05, other: 0.01, coverage: 1 });
  });

  it("household/FF9 [HH-51] two share classes of one fund: (30 + 20) × 80/20, its filing read once", async () => {
    const [mix] = await mixes("CLASSES");
    matches(mix, { usEquity: 0.5, usBond: 0.4, intlBond: 0.1, coverage: 1 });
    expect(sec.read).toEqual(["CLASSES", "BOND"]);
  });

  it("household/FF10 [HH-51] a held fund's report five months off counts; one nine months off is unknown", async () => {
    // 20 unknown; 30 bond + 50 stock = 80 known.
    const [mix] = await mixes("DATES");
    matches(mix, { usEquity: 0.625, usBond: 0.375, coverage: 0.8 });
  });

  it("household/FF11 [HH-51] a chain of funds is read four levels down; the fifth level is unknown", async () => {
    // Known through level 4: 50 + 25 + 12.5 + 6.25 + 3.125 = 96.875, all stock.
    const [mix] = await mixes("CHAIN1");
    matches(mix, { usEquity: 1, coverage: 0.96875 });
    // Read on its own, a fund near the end of the chain is whole.
    const [end] = await mixes("CHAIN5");
    matches(end, { usEquity: 0.5, usBond: 0.5, coverage: 1 });
  });

  it("household/FF12 [HH-51] a failed request leaves its part unknown until the next run reads it", async () => {
    sec.failing.add("BOND");
    const [first] = await mixes("TRUSTEE");
    matches(first, { usEquity: 1, coverage: 0.5 });
    sec.failing.clear();
    const [second] = await mixes("TRUSTEE");
    matches(second, {
      usEquity: 0.5,
      usBond: 0.4,
      intlBond: 0.1,
      coverage: 1,
    });
  });

  it("household/FF13 [HH-51] a mix an earlier reader stored is read again once, then left alone", async () => {
    sec.failing.add("STOCK");
    await mixes("RENAMED");
    // As an earlier version left it: stored, cached as final, checked today.
    ctx.db
      .insert(ctx.schema.secFilingCache)
      .values({
        accession: "nport-RENAMED",
        seriesId: "RENAMED",
        periodEnd: "2026-09-30",
        intlEquityPct: "0.750000",
        cashPct: "0.250000",
        coverage: "0.400000",
      })
      .run();
    ctx.db
      .delete(ctx.schema.appSettings)
      .where(eq(ctx.schema.appSettings.key, "sec_facts_reader_version"))
      .run();
    sec.failing.clear();
    const [mix] = await mixes("RENAMED");
    matches(mix, {
      usEquity: 0.54,
      intlEquity: 0.354,
      cash: 0.106,
      coverage: 1,
    });
    sec.read = [];
    await mixes("RENAMED");
    expect(sec.read).toEqual([]);
  });

  it("household/FF14 [HH-51] a derivative on a fund is not the fund: its 10% is other", async () => {
    const [mix] = await mixes("SWAP");
    matches(mix, { usEquity: 0.9, other: 0.1, coverage: 1 });
  });

  it("household/FF15 [HH-51] a stored mix that claims to know a loop's unknown part is corrected", async () => {
    await mixes("LOOPA");
    ctx.db
      .update(ctx.schema.securityFacts)
      .set({ usEquityPct: "1", usBondPct: "0", coverage: "1" })
      .run();
    // As in FF5: 60 stock and 20 bond known.
    const [mix] = await mixes("LOOPA");
    matches(mix, { usEquity: 0.75, usBond: 0.25, coverage: 0.8 });
  });

  it("household/FF16 [HH-51] a failed request in a new report keeps last quarter's fuller mix", async () => {
    await mixes("TRUSTEE");
    const facts = ctx.schema.securityFacts;
    ctx.db
      .update(facts)
      .set({ accession: "nport-last-quarter", asOf: "2026-06-30" })
      .run();
    ctx.db.delete(ctx.schema.secFilingCache).run();
    const reports = () =>
      ctx.db
        .select({ accession: facts.accession })
        .from(facts)
        .all()
        .map((r) => r.accession)
        .sort();
    sec.failing.add("BOND");
    await mixes("TRUSTEE");
    expect(reports()).toEqual(["nport-last-quarter"]);
    sec.failing.clear();
    await mixes("TRUSTEE");
    expect(reports()).toEqual(["nport-TRUSTEE", "nport-last-quarter"]);
  });

  it("household/FF18 [HH-51] a request that keeps failing doesn't freeze the mix: a newer report as well known, or six months on, is stored", async () => {
    const facts = ctx.schema.securityFacts;
    const newest = () =>
      ctx.db
        .select()
        .from(facts)
        .all()
        .sort((a, b) => b.asOf.localeCompare(a.asOf))[0]!;
    sec.failing.add("BOND");
    await mixes("TRUSTEE");
    // Last quarter's report, half known too: this quarter's replaces it.
    ctx.db
      .update(facts)
      .set({ accession: "nport-last-quarter", asOf: "2026-06-30" })
      .run();
    await mixes("TRUSTEE");
    expect(newest().accession).toBe("nport-TRUSTEE");
    // A whole mix nine months old no longer describes the fund.
    ctx.db.delete(facts).where(eq(facts.accession, "nport-last-quarter")).run();
    ctx.db
      .update(facts)
      .set({ accession: "nport-old", asOf: "2025-12-31", coverage: "1" })
      .run();
    await mixes("TRUSTEE");
    expect(newest().accession).toBe("nport-TRUSTEE");
    expect(Number(newest().coverage)).toBe(0.5);
  });

  it("household/FF17 [HH-51] a failed request to the wrong namesake doesn't hide the fund the LEI names", async () => {
    // 40 × (0.90, 0.09, 0.01) = 36, 3.6, 0.4; plus 60 stock.
    sec.failingHeaders.add("WORLD");
    const [mix] = await mixes("MISNAMED");
    matches(mix, {
      usEquity: 0.96,
      intlEquity: 0.036,
      cash: 0.004,
      coverage: 1,
    });
  });
});
