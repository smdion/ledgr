/**
 * projection.readings.getYearCompareSpending on both budget apps: synced years from the cache, an
 * older year read from the app for the comparison and never stored, and an app that fails.
 * The budget apps are mocked: no network call runs.
 */
import "./setup-mocks";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { BudgetApiError } from "@/lib/budget-api/errors";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import { projectionRouter } from "@/server/routers/projection";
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

const tx = (date: string, amount: number) => ({
  id: `t-${date}`,
  accountId: "a1",
  accountName: "Checking",
  date,
  amount,
  payeeName: "Corner Cafe",
  categoryId: "c-food",
  categoryName: "Dining",
  memo: null,
  cleared: true,
  approved: true,
  deleted: false,
});
const SYNCED = new Date(2026, 2, 31, 12);

function cacheWith(transactions: unknown[] | null) {
  mockCacheGet.mockImplementation(
    async (_db: unknown, _service: string, key: string) => {
      const data = key === "categories" ? [] : transactions;
      return data && { data, fetchedAt: SYNCED };
    },
  );
}

describe("projection.readings.getYearCompareSpending", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let cleanup: () => void;
  beforeAll(async () => {
    ({ caller, cleanup } = await createTestCaller());
  });
  afterAll(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    cacheWith([tx("2026-02-02", -90), tx("2025-01-06", -40)]);
  });
  const compare = (yearA: number, yearB: number) =>
    caller.projection.readings.getYearCompareSpending({ yearA, yearB });

  it("tells a household with no budget app so", async () => {
    mockActive.mockResolvedValue("none");
    expect(await compare(2025, 2026)).toMatchObject({
      status: "noBudgetApp",
      spending: null,
    });
    expect(mockCacheGet).not.toHaveBeenCalled();
  });

  it("refuses the same year twice", async () => {
    await expect(compare(2025, 2025)).rejects.toThrow(
      "Pick two different years.",
    );
  });

  describe.each(BUDGET_API_SERVICE_VALUES)("%s", (service) => {
    beforeEach(() => mockActive.mockResolvedValue(service));

    it("says it hasn't synced when nothing is cached", async () => {
      cacheWith(null);
      expect((await compare(2025, 2026)).status).toBe("notSynced");
    });

    it("compares two synced years, in either order, with no call to the app", async () => {
      const reading = await compare(2026, 2025);
      expect(reading.spending?.total).toMatchObject({ earlier: 40, later: 90 });
      expect(mockClientFor).not.toHaveBeenCalled();
    });

    it("reads an older year from the app and stores nothing", async () => {
      const getTransactions = vi
        .fn()
        .mockResolvedValue([tx("2024-01-05", -20), tx("2025-01-06", -40)]);
      mockClientFor.mockResolvedValue({ getTransactions });
      const reading = await compare(2024, 2025);
      expect(getTransactions).toHaveBeenCalledExactlyOnceWith("2024-01-01");
      expect(reading.spending?.total).toMatchObject({ earlier: 20, later: 40 });
      expect(mockCacheSet).not.toHaveBeenCalled();
    });

    const month = (name: string) => ({
      month: name,
      categories: [
        { id: "c-food", name: "Dining", groupName: "Food", budgeted: 10 },
      ],
    });
    const withBudget = (yearA: number, yearB: number) =>
      caller.projection.readings.getYearCompareSpending({
        yearA,
        yearB,
        withBudget: true,
      });

    it("reads the months' budgets from the app only when asked, and stores nothing", async () => {
      const getMonthBudgets = vi.fn(async (months: string[]) =>
        months.map(month),
      );
      mockClientFor.mockResolvedValue({ getMonthBudgets });
      expect((await compare(2025, 2026)).budget).toBeNull();
      expect(getMonthBudgets).not.toHaveBeenCalled();
      const { budget } = await withBudget(2025, 2026);
      expect(getMonthBudgets).toHaveBeenCalledExactlyOnceWith([
        "2025-01",
        "2025-02",
        "2025-03",
        "2026-01",
        "2026-02",
        "2026-03",
      ]);
      expect(budget?.years.earlier?.total).toMatchObject({
        earlier: 30,
        later: 40,
        change: 10,
      });
      expect(mockCacheSet).not.toHaveBeenCalled();
    });

    it("keeps the spending when the month budgets fail", async () => {
      mockClientFor.mockResolvedValue({
        getMonthBudgets: vi
          .fn()
          .mockRejectedValue(new BudgetApiError("down", "rate-limit", null)),
      });
      const reading = await withBudget(2025, 2026);
      expect(reading.spending?.total).toMatchObject({ earlier: 40, later: 90 });
      expect(reading.budget?.years).toEqual({ earlier: null, later: null });
      expect(reading.budget?.notes[0]).toContain("is limiting requests");
    });

    it("doesn't ask an app that just failed for its month budgets", async () => {
      const getMonthBudgets = vi.fn();
      mockClientFor.mockResolvedValue({
        getMonthBudgets,
        getTransactions: vi
          .fn()
          .mockRejectedValue(new BudgetApiError("down", "network", null)),
      });
      const { budget } = await withBudget(2024, 2025);
      expect(budget?.notes[0]).toContain("No budgeted amounts");
      expect(getMonthBudgets).not.toHaveBeenCalled();
    });

    it.each([
      ["auth", "needs reconnecting"],
      ["rate-limit", "is limiting requests"],
      ["network", "didn't return that year's transactions"],
    ] as const)(
      "keeps the synced year when the app fails with %s",
      async (code, says) => {
        mockClientFor.mockResolvedValue({
          getTransactions: vi
            .fn()
            .mockRejectedValue(new BudgetApiError("secret host", code, null)),
        });
        const reading = await compare(2024, 2025);
        expect(reading.spending?.total).toMatchObject({
          earlier: null,
          later: 40,
        });
        expect(reading.notes.join(" ")).toContain(says);
        expect(JSON.stringify(reading)).not.toContain("secret host");
      },
    );
  });
});
