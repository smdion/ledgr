/**
 * ActualClient's categories: goal writes, the category list and the month's
 * detail.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  ActualClient,
  resetActualWrapperGates,
} from "@/lib/budget-api/actual-client";
import { BudgetApiError } from "@/lib/budget-api/errors";
import {
  mockFetch,
  jsonResponse,
  settleThroughBackoff,
  fakeBackoffClock,
  pushGoal,
  categoryList,
} from "./actual-client-helpers";

describe("ActualClient", () => {
  let client: ActualClient;

  beforeEach(() => {
    mockFetch.mockReset();
    resetActualWrapperGates();
    client = new ActualClient(
      "http://actual.local",
      "test-api-key",
      "sync-id-123",
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Goal writes (prepareGoalWrite, then apply) go through
  // Actual's note-based #template mechanism — there's no structured goal
  // field the API can write (verified against @actual-app/api's docs).
  // See actual-goal-notes.ts for the pure merge logic; these tests cover
  // the HTTP plumbing (GET categories → GET note → merge → PUT note).
  describe("prepareGoalWrite: monthly", () => {
    it("appends a fresh #template line when the category has no note yet", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" })); // GET
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" })); // PUT
      await pushGoal(client, "cat-1", "monthly", 250);
      const [listCall, getCall, putCall] = mockFetch.mock.calls;
      expect(listCall![0]).toMatch(/\/categories$/);
      expect(getCall![0]).toContain("/notes/category/cat-1");
      expect(putCall![0]).toContain("/notes/category/cat-1");
      expect(putCall![1].method).toBe("PUT");
      expect(JSON.parse(putCall![1].body).data).toBe("#template 250");
    });

    it("replaces just the amount when a matching-shape #template already exists, preserving other note text", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(
        jsonResponse({ data: "Rent category\n#template 100" }),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" }));
      await pushGoal(client, "cat-1", "monthly", 175);
      const putCall = mockFetch.mock.calls[2];
      expect(JSON.parse(putCall![1].body).data).toBe(
        "Rent category\n#template 175",
      );
    });

    it("throws a BudgetApiError with code 'conflict' and does NOT call PUT when an incompatible #template already exists", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(
        jsonResponse({ data: "#template 10% of Paycheck" }),
      );
      await expect(
        pushGoal(client, "cat-1", "monthly", 250),
      ).rejects.toMatchObject({ name: "BudgetApiError", code: "conflict" });
      expect(mockFetch).toHaveBeenCalledTimes(2); // only the GETs
    });

    it("rejects with a real BudgetApiError instance on conflict (not a generic Error)", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(
        jsonResponse({ data: "#template 10% of Paycheck" }),
      );
      await expect(
        pushGoal(client, "cat-1", "monthly", 250),
      ).rejects.toBeInstanceOf(BudgetApiError);
    });
  });

  describe("prepareGoalWrite: reads only", () => {
    it("reads the note when prepared and writes it only on apply", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      const write = await client.prepareGoalWrite("cat-1", "monthly", 250);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(
        mockFetch.mock.calls.every(
          (call) => (call[1]?.method ?? "GET") === "GET",
        ),
      ).toBe(true);
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" }));
      await write.apply();
      expect(mockFetch.mock.calls[2]![1].method).toBe("PUT");
    });
  });

  describe("prepareGoalWrite: a link to a category Actual no longer has", () => {
    // Actual answers a note PUT to a gone category with 200, so the
    // write is refused before it.
    it("is refused before any note is read or written, naming no id", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      const refused = await client
        .prepareGoalWrite("cat-gone", "monthly", 250)
        .catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(BudgetApiError);
      expect(refused).toMatchObject({
        code: "orphaned-link",
        service: "Actual",
      });
      expect((refused as Error).message).not.toContain("cat-gone");
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("reads the category list once for every goal a push prepares", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1", "cat-2"));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      await client.prepareGoalWrite("cat-1", "monthly", 250);
      await client.prepareGoalWrite("cat-2", "monthly", 50);
      const lists = mockFetch.mock.calls.filter(([url]) =>
        String(url).endsWith("/categories"),
      );
      expect(lists).toHaveLength(1);
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it("reads it again after a failed read", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ error: "bad" }, 400));
      await expect(
        client.prepareGoalWrite("cat-1", "monthly", 250),
      ).rejects.toMatchObject({ code: "client" });
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      await client.prepareGoalWrite("cat-1", "monthly", 250);
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
  });

  describe("prepareGoalWrite: target-balance", () => {
    it("writes an 'up to' template, distinct from the fixed-amount shape", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" }));
      await pushGoal(client, "cat-1", "target-balance", 5000);
      const putCall = mockFetch.mock.calls[2];
      expect(JSON.parse(putCall![1].body).data).toBe("#template up to 5000");
    });

    it("a fixed-amount template does not satisfy a target-balance write — treated as conflict, not replaced", async () => {
      mockFetch.mockReturnValueOnce(categoryList("cat-1"));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "#template 100" }));
      await expect(
        pushGoal(client, "cat-1", "target-balance", 5000),
      ).rejects.toMatchObject({ code: "conflict" });
    });
  });

  describe("getCategories", () => {
    it("merges categories into groups, enriched with the current month's real numbers", async () => {
      // Verified live, 2026-08-31: the bare /categorygroups + /categories
      // endpoints carry only id/name/hidden/group_id — NO budgeted/spent/
      // balance/goal keys at all (unlike YNAB, whose categories endpoint
      // does carry a real running balance). Those numbers are inherently
      // month-scoped in Actual and only come back from /months/:id, which
      // getCategories() now fetches and merges in by category id. This
      // test previously mocked budgeted/spent/balance directly on the bare
      // /categories response — a shape that doesn't exist on Actual's real
      // API and silently encoded the bug (every Actual household's
      // category/goal balance read as $0).
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [
            {
              id: "g1",
              name: "Bills",
              is_income: false,
              hidden: false,
              categories: [],
            },
          ],
        }),
      );
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [
            {
              id: "c1",
              name: "Rent",
              group_id: "g1",
              hidden: false,
            },
          ],
        }),
      );
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-08",
            totalIncome: 0,
            totalBudgeted: 0,
            totalSpent: 0,
            toBudget: 0,
            categoryGroups: [
              {
                id: "g1",
                name: "Bills",
                is_income: false,
                hidden: false,
                categories: [
                  {
                    id: "c1",
                    name: "Rent",
                    group_id: "g1",
                    is_income: false,
                    hidden: false,
                    budgeted: 150000, // cents = $1500
                    spent: -140000,
                    balance: 10000,
                  },
                ],
              },
            ],
          },
        }),
      );
      // getCategories() now also overlays note-parsed goal amounts (see
      // overlayNoteGoals) -- one GET /notes/category/:id per category.
      // No #template here, so this category's goalTarget stays whatever
      // getMonthDetail/mapCategory already produced (undefined -- this
      // fixture doesn't set a `goal` field either).
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      const groups = await client.getCategories(new Date());
      expect(groups).toHaveLength(1);
      expect(groups[0]!.name).toBe("Bills");
      expect(groups[0]!.categories[0]).toMatchObject({
        name: "Rent",
        budgeted: 1500,
        balance: 100,
      });
    });

    it("falls back to $0 for a category the current month doesn't report (no crash)", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [
            {
              id: "g1",
              name: "Bills",
              is_income: false,
              hidden: false,
              categories: [],
            },
          ],
        }),
      );
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [{ id: "c1", name: "Rent", group_id: "g1", hidden: false }],
        }),
      );
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-08",
            totalIncome: 0,
            totalBudgeted: 0,
            totalSpent: 0,
            toBudget: 0,
            categoryGroups: [],
          },
        }),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      const groups = await client.getCategories(new Date());
      expect(groups[0]!.categories[0]).toMatchObject({
        name: "Rent",
        budgeted: 0,
        balance: 0,
      });
    });
  });

  describe("getMonthDetail", () => {
    // Real shape re-verified live: totalIncome/totalBudgeted/totalSpent/
    // toBudget at the top level, categories nested under categoryGroups —
    // NOT a flat top-level `categories` array. The old flat-shaped mock
    // (and matching client code) meant this ALWAYS returned an empty
    // categories array against the real wrapper — see mapMonthDetail's
    // docblock.
    it("maps the month summary and flattens categoryGroups into one categories array", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-01",
            totalIncome: 500000,
            totalBudgeted: -400000,
            totalSpent: -350000,
            toBudget: 100000,
            categoryGroups: [
              {
                id: "g1",
                name: "Housing",
                is_income: false,
                hidden: false,
                categories: [
                  {
                    id: "c1",
                    name: "Rent",
                    group_id: "g1",
                    is_income: false,
                    hidden: false,
                    budgeted: 150000,
                    spent: -140000,
                    balance: 10000,
                  },
                ],
              },
              {
                id: "g2",
                name: "Food",
                is_income: false,
                hidden: false,
                categories: [
                  {
                    id: "c2",
                    name: "Groceries",
                    group_id: "g2",
                    is_income: false,
                    hidden: false,
                    budgeted: 60000,
                    spent: -55000,
                    balance: 5000,
                  },
                ],
              },
            ],
          },
        }),
      );
      // getMonthDetail() overlays note-parsed goal amounts (see
      // overlayNoteGoals) -- one GET /notes/category/:id per category,
      // no #template in either fixture so goalTarget is unaffected here.
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "" }));
      const detail = await client.getMonthDetail("2026-01");
      expect(detail.month).toBe("2026-01");
      const url = mockFetch.mock.calls[0]![0] as string;
      expect(url).toContain("/months/2026-01");
      expect(detail.income).toBe(5000);
      // totalBudgeted comes back negative from Actual — mapped to a
      // positive dollar amount matching the per-category convention.
      expect(detail.budgeted).toBe(4000);
      expect(detail.categories).toHaveLength(2);
      expect(detail.categories.map((c) => c.name)).toEqual([
        "Rent",
        "Groceries",
      ]);
      expect(detail.categories[0]!.groupName).toBe("Housing");
      expect(detail.categories[1]!.groupName).toBe("Food");
    });

    // Live-user bug, 2026-08-30: every caller in this codebase
    // (sync/preview.ts, services/sync/sync-all.ts, budget-api/cache.ts) computes `month` as YNAB's own
    // native format, `YYYY-MM-01` (a full ISO date) -- correct for YNAB's
    // real API, but Actual's actual-http-api wrapper's `/months/:id` route
    // rejects anything but the shorter `YYYY-MM` with a real 400 error
    // ("Invalid month format, use YYYY-MM: 2026-08-01"). This was a
    // genuine, previously-unexercised bug: the pre-existing test above
    // only ever passed the already-short "2026-01" form, so the mismatch
    // never surfaced until a real sync attempt hit it live.
    it("strips the day component from a YYYY-MM-01 month before building the URL (Actual's API rejects the day)", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-08",
            totalIncome: 0,
            totalBudgeted: 0,
            totalSpent: 0,
            toBudget: 0,
            categoryGroups: [],
          },
        }),
      );
      await client.getMonthDetail("2026-08-01");
      const url = mockFetch.mock.calls[0]![0] as string;
      expect(url).toContain("/months/2026-08");
      expect(url).not.toContain("2026-08-01");
    });

    // Found live, 2026-09-01: a budget push-preview showed every linked
    // category's "current" value as $0, even for categories already
    // pushed successfully -- goalTarget was reading Actual's structured
    // `goal` field, which prepareGoalWrite's note-based write never touches.
    // overlayNoteGoals is the fix: read the note back and prefer it.
    it("overrides goalTarget with the note-parsed amount when a #template is present, even though the structured goal field says something else", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-01",
            totalIncome: 0,
            totalBudgeted: 0,
            totalSpent: 0,
            toBudget: 0,
            categoryGroups: [
              {
                id: "g1",
                name: "Bills",
                is_income: false,
                hidden: false,
                categories: [
                  {
                    id: "c1",
                    name: "Rent",
                    group_id: "g1",
                    is_income: false,
                    hidden: false,
                    budgeted: 0,
                    spent: 0,
                    balance: 0,
                    goal: 0, // structured field: stale/never-written
                  },
                ],
              },
            ],
          },
        }),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "#template 450" }));
      const detail = await client.getMonthDetail("2026-01");
      expect(detail.categories[0]!.goalTarget).toBe(450);
      const noteCall = mockFetch.mock.calls[1]!;
      expect(noteCall[0]).toContain("/notes/category/c1");
    });

    it("a category has no goal unless its note has a #template: Actual sends no goal field", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-01",
            totalIncome: 0,
            totalBudgeted: 0,
            totalSpent: 0,
            toBudget: 0,
            categoryGroups: [
              {
                id: "g1",
                name: "Bills",
                is_income: false,
                hidden: false,
                categories: [
                  {
                    id: "c1",
                    name: "Rent",
                    group_id: "g1",
                    is_income: false,
                    hidden: false,
                    budgeted: 0,
                    spent: 0,
                    balance: 0,
                    goal: 30000, // $300, set directly in Actual's own UI
                  },
                ],
              },
            ],
          },
        }),
      );
      mockFetch.mockReturnValueOnce(
        jsonResponse({ data: "Just a free-text note, no goal" }),
      );
      const detail = await client.getMonthDetail("2026-01");
      expect(detail.categories[0]!.goalTarget).toBeUndefined();
    });

    it("a note still failing after its second try stops the read: its goal would be cached as unset", async () => {
      const monthBody = {
        data: {
          month: "2026-01",
          totalIncome: 0,
          totalBudgeted: 0,
          totalSpent: 0,
          toBudget: 0,
          categoryGroups: [
            {
              id: "g1",
              name: "Bills",
              is_income: false,
              hidden: false,
              categories: [
                {
                  id: "c1",
                  name: "Rent",
                  group_id: "g1",
                  is_income: false,
                  hidden: false,
                  budgeted: 0,
                  spent: 0,
                  balance: 0,
                },
              ],
            },
          ],
        },
      };
      mockFetch.mockImplementation((url: string) =>
        url.includes("/notes/")
          ? Promise.reject(new TypeError("fetch failed"))
          : jsonResponse(monthBody),
      );
      fakeBackoffClock();
      const done = expect(
        client.getMonthDetail("2026-01"),
      ).rejects.toMatchObject({
        code: "network",
        message: expect.stringMatching(/note for Rent/),
      });
      await settleThroughBackoff(done);
    });

    it("a note fetch that fails for a reason that isn't transient fails the call: a goal left out would read as unset", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: {
            month: "2026-01",
            totalIncome: 0,
            totalBudgeted: 0,
            totalSpent: 0,
            toBudget: 0,
            categoryGroups: [
              {
                id: "g1",
                name: "Bills",
                is_income: false,
                hidden: false,
                categories: [
                  {
                    id: "c1",
                    name: "Rent",
                    group_id: "g1",
                    is_income: false,
                    hidden: false,
                    budgeted: 0,
                    spent: 0,
                    balance: 0,
                    goal: 30000,
                  },
                ],
              },
            ],
          },
        }),
      );
      // A missing note is a 200 with `data: ""` (the wrapper's route), so a
      // 404 is a real error.
      mockFetch.mockReturnValueOnce(jsonResponse({ error: "not found" }, 404));
      await expect(client.getMonthDetail("2026-01")).rejects.toMatchObject({
        code: "client",
      });
    });
  });
});
