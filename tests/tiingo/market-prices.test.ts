/**
 * Benchmark month-end prices, built from the stored daily closes, and how those are stored.
 * Invented funds and prices; Tiingo is a stubbed fetch, never the real service.
 */
import "../routers/setup-mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestCallerFor } from "../routers/setup";
import * as sqlite from "@/lib/db/schema-sqlite";
import {
  getDailyMarketCloses,
  readBenchmarkMonthlyPrices,
} from "@/server/services/investments/market-prices";
import { investmentsRouter } from "@/server/routers/investments";
import { addDays } from "@/lib/utils/date";
import { tiingoPrice } from "../fixtures/tiingo";

vi.mock("@/lib/tiingo/connection", () => ({
  getTiingoApiKey: async () => "example-key",
}));

const LATEST = "2026-01-14";
/** One close a day from the start asked to LATEST; EXBAD's are malformed. */
const mockFetch = vi.fn((url: string) => {
  const asked = /startDate=([\d-]+)/.exec(url)![1]!;
  const rows = [];
  for (let d = asked; d <= LATEST; d = addDays(d, 1))
    rows.push(
      tiingoPrice({
        date: `${d}T00:00:00.000Z`,
        close: url.includes("/EXBAD/") ? "301.25" : 100,
      }),
    );
  return Promise.resolve(new Response(JSON.stringify(rows)));
});
vi.stubGlobal("fetch", mockFetch);

const createTestCaller = createTestCallerFor({
  investments: investmentsRouter,
});

describe("benchmark month-end prices", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  beforeAll(async () => {
    ctx = await createTestCaller();
  });
  afterAll(() => {
    ctx.cleanup();
    vi.unstubAllGlobals();
  });
  const store = (
    ticker: string,
    rows: [date: string, close: string, divCash?: string][],
  ) =>
    ctx.db
      .insert(sqlite.marketCloses)
      .values(
        rows.map(([date, close, divCash = "0"]) => ({
          ticker,
          date,
          close,
          divCash,
        })),
      )
      .run();
  const daysOf = (ticker: string) =>
    ctx.db
      .select()
      .from(sqlite.marketCloses)
      .all()
      .filter((r) => r.ticker === ticker)
      .map((r) => r.date)
      .sort();

  it("are read from the stored closes, with no fetch", async () => {
    store("EXONE", [
      ["2024-11-29", "90"],
      ["2024-12-30", "98"],
      ["2024-12-31", "100"],
      // $2 paid out: the price falls by it, the return doesn't.
      ["2025-01-30", "98", "2"],
      ["2025-01-31", "98"],
      ["2025-02-03", "99"],
    ]);
    store("EXTWO", [["2025-01-31", "50"]]);
    const prices = await readBenchmarkMonthlyPrices(
      ctx.rawDb,
      ["EXONE", "EXTWO", "EXNONE"],
      2025,
    );
    expect(mockFetch).not.toHaveBeenCalled();
    const one = prices.get("EXONE")!;
    expect([...one.keys()]).toEqual([
      "2024-11",
      "2024-12",
      "2025-01",
      "2025-02",
    ]);
    expect(one.get("2025-01")! / one.get("2024-12")!).toBeCloseTo(1, 10);
    expect([...prices.get("EXTWO")!.keys()]).toEqual(["2025-01"]);
    expect(prices.has("EXNONE")).toBe(false);
  });

  it("a later year reads only the months from its previous November", async () => {
    const prices = await readBenchmarkMonthlyPrices(ctx.rawDb, ["EXONE"], 2026);
    expect(prices.size).toBe(0);
  });

  it("a history longer than one insert holds is stored whole", async () => {
    await getDailyMarketCloses(ctx.rawDb, "EXLONG", "2005-11-01", LATEST);
    const days = daysOf("EXLONG");
    expect(days[0]).toBe("2005-11-01");
    expect(days.at(-1)).toBe(LATEST);
    // Every calendar day: 20 years, over SQLite's limit on one insert's values.
    expect(days).toHaveLength(7380);
  });

  it("a fund stored up to last year is asked for from there, so no day is skipped", async () => {
    store("EXGAP", [["2025-12-01", "100"]]);
    mockFetch.mockClear();
    await getDailyMarketCloses(ctx.rawDb, "EXGAP", "2026-01-04", LATEST);
    expect(mockFetch.mock.calls[0]![0]).toContain("startDate=2025-12-01");
    expect(daysOf("EXGAP")).toHaveLength(45);
  });

  it("a distribution posted after its day was stored reaches the stored day", async () => {
    store("EXLATE", [
      ["2025-12-31", "100"],
      ["2026-01-06", "98"],
      ["2026-01-10", "98"],
    ]);
    // Only the days asked for come back, Jan 6's $2 payout now with them.
    mockFetch.mockImplementationOnce((url: string) => {
      const asked = /startDate=([\d-]+)/.exec(url)![1]!;
      const answer = ["2026-01-06", "2026-01-10", LATEST]
        .filter((day) => day >= asked)
        .map((day) =>
          tiingoPrice({
            date: `${day}T00:00:00.000Z`,
            close: 98,
            divCash: day === "2026-01-06" ? 2 : 0,
          }),
        );
      return Promise.resolve(new Response(JSON.stringify(answer)));
    });
    await getDailyMarketCloses(ctx.rawDb, "EXLATE", "2025-12-31", LATEST);
    const prices = (
      await readBenchmarkMonthlyPrices(ctx.rawDb, ["EXLATE"], 2026)
    ).get("EXLATE")!;
    expect(prices.get("2026-01")! / prices.get("2025-12")!).toBeCloseTo(1, 10);
  });

  it("a malformed answer stores nothing", async () => {
    expect(
      await getDailyMarketCloses(ctx.rawDb, "EXBAD", "2026-01-04", LATEST),
    ).toBeNull();
    expect(daysOf("EXBAD")).toEqual([]);
  });
});
