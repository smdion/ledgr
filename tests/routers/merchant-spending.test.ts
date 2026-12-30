/**
 * projection.readings.getMerchantSpending on both budget apps: the synced years from the cache,
 * older years fetched for the search and never stored, and the states with nothing to search.
 * The budget apps are mocked: no network call runs.
 */
import "./setup-mocks";
import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";
import { projectionRouter } from "@/server/routers/projection";
import { BudgetApiError } from "@/lib/budget-api/errors";
import * as schema from "@/lib/db/schema-sqlite";
import { createTestCallerFor } from "./setup";

const mockActive = vi.fn();
const mockCacheGet = vi.fn();
const mockCacheSet = vi.fn();
const mockClientFor = vi.fn();

vi.mock("@/lib/budget-api", () => ({
  getActiveBudgetApi: (...args: unknown[]) => mockActive(...args),
  cacheGet: (...args: unknown[]) => mockCacheGet(...args),
  cacheSet: (...args: unknown[]) => mockCacheSet(...args),
  getClientForService: (...args: unknown[]) => mockClientFor(...args),
}));

const createTestCaller = createTestCallerFor({ projection: projectionRouter });

const tx = (date: string, amount: number, payeeName = "Corner Cafe") => ({
  id: `t-${date}`,
  accountId: "a1",
  accountName: "Checking",
  date,
  amount,
  payeeName,
  categoryId: "c-food",
  categoryName: "Dining",
  memo: null,
  cleared: true,
  approved: true,
  deleted: false,
});

const SYNCED = new Date(2026, 2, 1, 12);
const categories = [
  { name: "Everyday", categories: [{ id: "c-food", name: "Dining" }] },
];

function cacheWith(transactions: unknown[] | null) {
  mockCacheGet.mockImplementation(
    async (_db: unknown, _service: string, key: string) => {
      if (key === "categories") return { data: categories, fetchedAt: SYNCED };
      return transactions && { data: transactions, fetchedAt: SYNCED };
    },
  );
}

describe("projection.readings.getMerchantSpending", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: Awaited<ReturnType<typeof createTestCaller>>["db"];
  let cleanup: () => void;

  beforeAll(async () => {
    ({ caller, db, cleanup } = await createTestCaller());
  });
  afterAll(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    mockClientFor.mockResolvedValue(null);
  });

  const search = (input: { search: string; fromYear?: number }) =>
    caller.projection.readings.getMerchantSpending(input);

  it("refuses a search with fewer than two letters or digits", async () => {
    await expect(search({ search: "--" })).rejects.toThrow(
      "at least two letters or digits",
    );
  });

  it("tells a household with no budget app so", async () => {
    mockActive.mockResolvedValue("none");
    const reading = await search({ search: "corner" });
    expect(reading).toMatchObject({
      verdict: { kind: "noBudgetApp" },
      years: [],
    });
    expect(mockCacheGet).not.toHaveBeenCalled();
  });

  it.each(["ynab", "actual"] as const)(
    "says %s hasn't synced when nothing is cached",
    async (service) => {
      mockActive.mockResolvedValue(service);
      cacheWith(null);
      const reading = await search({ search: "corner" });
      expect(reading.verdict.kind).toBe("notSynced");
    },
  );

  it.each(["ynab", "actual"] as const)(
    "searches %s's synced years with no call to the app",
    async (service) => {
      mockActive.mockResolvedValue(service);
      cacheWith([
        tx("2026-02-02", -9),
        tx("2025-06-06", -4),
        tx("2025-06-07", -50, "Hardware Barn"),
      ]);
      const reading = await search({ search: "corner" });
      expect(reading).toMatchObject({
        leads: "cached",
        from: "2025-01-01",
        through: "2026-03-01",
        years: [
          { year: 2026, spent: 9, count: 1 },
          { year: 2025, spent: 4, count: 1 },
        ],
      });
      expect(mockClientFor).not.toHaveBeenCalled();
    },
  );

  it.each(["ynab", "actual"] as const)(
    "fetches %s's older years for the search alone, at most ten years back, and stores nothing",
    async (service) => {
      mockActive.mockResolvedValue(service);
      cacheWith([tx("2026-02-02", -9)]);
      const getTransactions = vi
        .fn()
        .mockResolvedValue([tx("2019-05-05", -20), tx("2026-02-02", -9)]);
      mockClientFor.mockResolvedValue({ getTransactions });
      const reading = await search({ search: "corner", fromYear: 2000 });
      expect(getTransactions).toHaveBeenCalledWith("2017-01-01", undefined);
      expect(reading).toMatchObject({ leads: "fetched", from: "2017-01-01" });
      expect(reading.years.find((y) => y.year === 2026)).toMatchObject({
        spent: 9,
        count: 1,
      });
      expect(reading.years.find((y) => y.year === 2019)).toMatchObject({
        spent: 20,
        source: "fetched",
      });
      expect(mockCacheSet).not.toHaveBeenCalled();
      expect(db.select().from(schema.budgetApiCache).all()).toEqual([]);
    },
  );

  it.each([
    ["ynab", "YNAB"],
    ["actual", "Actual Budget"],
  ] as const)(
    "reads %s's years with only a tracking account's entries as no data, never $0",
    async (service, app) => {
      mockActive.mockResolvedValue(service);
      // Entries typed on an old account's value: no category, so no spending.
      const tracked = (date: string, amount: number) => ({
        ...tx(date, amount),
        categoryId: null,
        categoryName: null,
      });
      const synced = [
        tx("2026-02-02", -50, "Hardware Barn"),
        tx("2025-03-04", -120),
      ];
      cacheWith(synced);
      mockClientFor.mockResolvedValue({
        getTransactions: vi
          .fn()
          .mockResolvedValue([
            tracked("2023-02-01", 21_000),
            tracked("2024-02-01", -3_000),
            ...synced,
          ]),
      });
      const reading = await search({ search: "corner", fromYear: 2023 });
      expect(reading.years.map((y) => [y.year, y.spent, y.count])).toEqual([
        [2026, 0, 0],
        [2025, 120, 1],
        [2024, null, null],
        [2023, null, null],
      ]);
      expect(reading.sentence).toContain(
        `${app}'s history starts 2025-03-04: earlier years have no data, not $0.`,
      );
    },
  );

  it("fetches nothing when the year asked for is already synced", async () => {
    mockActive.mockResolvedValue("ynab");
    cacheWith([]);
    await search({ search: "corner", fromYear: 2025 });
    expect(mockClientFor).not.toHaveBeenCalled();
  });

  it.each([
    ["server", 503, "failed"],
    ["bad-response", 200, "failed"],
    ["auth", 401, "reconnect"],
    ["rate-limit", 429, "rateLimited"],
  ] as const)(
    "answers from the synced years on a %s failure, saying why (%s)",
    async (code, status, failed) => {
      mockActive.mockResolvedValue("ynab");
      cacheWith([tx("2026-02-02", -9)]);
      mockClientFor.mockResolvedValue({
        getTransactions: vi
          .fn()
          .mockRejectedValue(new BudgetApiError("down", code, status)),
      });
      const reading = await search({ search: "corner", fromYear: 2020 });
      expect(reading).toMatchObject({
        leads: "cached",
        olderFailed: failed,
        from: "2025-01-01",
      });
    },
  );

  it("asks to reconnect when the app has no readable connection", async () => {
    mockActive.mockResolvedValue("actual");
    cacheWith([]);
    const reading = await search({ search: "corner", fromYear: 2020 });
    expect(reading.olderFailed).toBe("reconnect");
  });

  it("fails on an error that isn't the app's, never reading it as a state", async () => {
    mockActive.mockResolvedValue("ynab");
    cacheWith([]);
    mockClientFor.mockResolvedValue({
      getTransactions: vi.fn().mockRejectedValue(new TypeError("bad code")),
    });
    await expect(search({ search: "corner", fromYear: 2020 })).rejects.toThrow(
      "bad code",
    );
  });
});
