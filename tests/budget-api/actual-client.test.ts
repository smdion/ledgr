/**
 * ActualClient: the connection, accounts and balances, errors, the cold
 * wrapper gate and URLs. Transactions are in actual-client-transactions, and
 * categories, goals and months in actual-client-categories.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  ActualClient,
  resetActualWrapperGates,
} from "@/lib/budget-api/actual-client";
import {
  mockFetch,
  jsonResponse,
  settleThroughBackoff,
  fakeBackoffClock,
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

  describe("testConnection", () => {
    it("resolves when the budget answers", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: [] }));
      await expect(client.testConnection()).resolves.toBeUndefined();
    });

    it("lets a bad answer through, naming Actual and the field", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: null }));
      await expect(client.testConnection()).rejects.toMatchObject({
        code: "bad-response",
        service: "Actual",
        field: "data",
      });
    });
  });

  describe("getBudgetName", () => {
    it("returns formatted sync ID", async () => {
      const name = await client.getBudgetName();
      expect(name).toContain("Actual");
      expect(name).toContain("sync-id-");
    });
  });

  describe("getAccounts", () => {
    it("maps Actual accounts to BudgetAccount format", async () => {
      // First call: /accounts list
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [
            {
              id: "acct-1",
              name: "Checking",
              type: "checking",
              offbudget: false,
              closed: false,
              balance: 15000, // cents = $150
            },
          ],
        }),
      );
      // Second call: /accounts/{id}/balance
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 15000 }));

      const accounts = await client.getAccounts();
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toMatchObject({
        id: "acct-1",
        name: "Checking",
        type: "other",
        onBudget: true,
        closed: false,
        balance: 150,
      });
    });

    it('every account is "other": the wrapper\'s list carries no type', async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [
            { id: "a1", name: "Savings", offbudget: false, closed: false },
            { id: "a2", name: "Invest", offbudget: true, closed: false },
          ],
        }),
      );
      mockFetch.mockReturnValue(jsonResponse({ data: 0 }));
      const accounts = await client.getAccounts();
      expect(accounts.map((a) => a.type)).toEqual(["other", "other"]);
    });
  });

  describe("getAccounts — a balance that won't come", () => {
    const list = jsonResponse({
      data: [
        {
          id: "a1",
          name: "Checking",
          type: "checking",
          offbudget: false,
          closed: false,
        },
        {
          id: "a2",
          name: "Car loan",
          type: "other",
          offbudget: true,
          closed: false,
        },
      ],
    });

    it("a balance failing in the parallel pass is retried on its own", async () => {
      let a2Calls = 0;
      mockFetch.mockImplementation((url: string) => {
        if (url.endsWith("/accounts")) return list;
        if (url.includes("/a2/")) {
          a2Calls++;
          if (a2Calls === 1)
            return Promise.reject(new TypeError("fetch failed"));
          return jsonResponse({ data: -1234500 });
        }
        return jsonResponse({ data: 50000 });
      });
      fakeBackoffClock();
      const accounts = await settleThroughBackoff(client.getAccounts());
      expect(accounts.map((a) => a.balance)).toEqual([500, -12345]);
    });

    it("still failing, the sync stops — never a $0 balance", async () => {
      mockFetch.mockImplementation((url: string) => {
        if (url.endsWith("/accounts")) return list;
        if (url.includes("/a2/"))
          return Promise.reject(new TypeError("fetch failed"));
        return jsonResponse({ data: 50000 });
      });
      fakeBackoffClock();
      const done = expect(client.getAccounts()).rejects.toThrow(
        /didn't return a balance for Car loan — nothing was synced/,
      );
      await settleThroughBackoff(done);
    });

    it("the error keeps the failure's code, never a plain Error", async () => {
      mockFetch.mockImplementation((url: string) => {
        if (url.endsWith("/accounts")) return list;
        if (url.includes("/a2/"))
          return Promise.reject(new TypeError("fetch failed"));
        return jsonResponse({ data: 50000 });
      });
      fakeBackoffClock();
      const done = expect(client.getAccounts()).rejects.toMatchObject({
        name: "BudgetApiError",
        code: "network",
      });
      await settleThroughBackoff(done);
    });

    it("a failure that isn't transient stops at once, without the second try", async () => {
      let a2Calls = 0;
      mockFetch.mockImplementation((url: string) => {
        if (url.endsWith("/accounts")) return list;
        if (url.includes("/a2/")) {
          a2Calls++;
          return jsonResponse({ error: "unauthorized" }, 401);
        }
        return jsonResponse({ data: 50000 });
      });
      await expect(client.getAccounts()).rejects.toMatchObject({
        code: "auth",
      });
      expect(a2Calls).toBe(1);
    });
  });

  describe("getAccountBalance", () => {
    it("returns balance in dollars from cents", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 5000 }));
      expect(await client.getAccountBalance("acct-1")).toBe(50);
    });
  });

  describe("error handling", () => {
    it("throws a typed auth error on 401 (M19)", async () => {
      // v0.5: actual-client throws BudgetApiError instead of generic Error.
      // The auth code is non-retryable so the failure surfaces immediately
      // (avoids the 3-attempt backoff that retryable codes incur).
      mockFetch.mockReturnValueOnce(jsonResponse({}, 401));
      await expect(client.getAccountBalance("x")).rejects.toThrow(
        /Authentication failed.*401/,
      );
    });
  });

  describe("cold wrapper gate", () => {
    const noBudget = () =>
      jsonResponse({ error: "No budget file is open" }, 404);
    /** The wrapper's 500 for both the cold race and a real rejection. */
    const unknownError = () =>
      jsonResponse(
        {
          error:
            "Unknown error while interacting with Actual Api. See server logs for more information",
        },
        500,
      );
    /** The nth request's path (after the budget) and method. */
    const sentAt = (n: number) => {
      const [url, init] = mockFetch.mock.calls[n]!;
      return {
        path: String(url).split("/budgets/sync-id-123")[1],
        method: init?.method ?? "GET",
      };
    };

    it("runs the first request to a cold wrapper alone", async () => {
      let releaseFirst!: () => void;
      mockFetch.mockReturnValueOnce(
        new Promise((resolve) => {
          releaseFirst = () => resolve(jsonResponse({ data: 100 }));
        }),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 200 }));

      const first = client.getAccountBalance("a1");
      const second = client.getAccountBalance("a2");
      await new Promise((r) => setTimeout(r, 0));
      expect(mockFetch).toHaveBeenCalledTimes(1);

      releaseFirst();
      expect(await first).toBe(1);
      expect(await second).toBe(2);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("lets requests run concurrently once the wrapper is warm", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValue(new Promise(() => {}));
      void client.getAccountBalance("a1");
      void client.getAccountBalance("a2");
      await new Promise((r) => setTimeout(r, 0));
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it("fails waiters with the first request's load failure", async () => {
      mockFetch.mockReturnValueOnce(noBudget());

      const results = await Promise.allSettled([
        client.getAccountBalance("a1"),
        client.getAccountBalance("a2"),
      ]);
      expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("goes cold and retries once when a warm wrapper loses its budget", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(noBudget());
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 500 }));
      expect(await client.getAccountBalance("a1")).toBe(5);
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it("a write that may have been applied is not sent again; the wrapper goes cold", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      // A POST hitting a server error: it may have been applied. The read
      // that follows fails to load the budget too, so the wrapper is cold.
      mockFetch.mockReturnValueOnce(unknownError());
      mockFetch.mockReturnValueOnce(unknownError());
      await expect(
        client.createTransaction({
          accountId: "a1",
          date: "2026-01-15",
          amount: -10,
          payeeName: "x",
          memo: null,
          cleared: false,
          reconciled: false,
        } as never),
      ).rejects.toThrow();
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(sentAt(2)).toEqual({ path: "/accounts", method: "GET" });

      // Cold now: the next request runs alone.
      let release!: () => void;
      mockFetch.mockReturnValueOnce(
        new Promise((resolve) => {
          release = () => resolve(jsonResponse({ data: 100 }));
        }),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 200 }));
      const first = client.getAccountBalance("a1");
      const second = client.getAccountBalance("a2");
      await new Promise((r) => setTimeout(r, 0));
      expect(mockFetch).toHaveBeenCalledTimes(4);
      release();
      await Promise.all([first, second]);
    });

    // The cold race and a real rejection answer the same 500, so after a
    // write's 500 one read of /accounts decides.
    it("a write's 500 is a real rejection when the wrapper then answers a read: thrown, sent once, still warm", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(unknownError());
      mockFetch.mockReturnValueOnce(jsonResponse({ data: [] }));
      await expect(client.deleteTransaction("tx-1")).rejects.toMatchObject({
        code: "server",
        status: 500,
      });
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(sentAt(1)).toEqual({
        path: "/transactions/tx-1",
        method: "DELETE",
      });
      expect(sentAt(2)).toEqual({ path: "/accounts", method: "GET" });

      // Still warm: requests run together.
      mockFetch.mockReturnValue(new Promise(() => {}));
      void client.getAccountBalance("a1");
      void client.getAccountBalance("a2");
      await new Promise((r) => setTimeout(r, 0));
      expect(mockFetch).toHaveBeenCalledTimes(5);
    });

    it("a write's 500 is the cold race when the read fails to load too: sent once more", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(unknownError());
      mockFetch.mockReturnValueOnce(unknownError());
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" }));
      await client.deleteTransaction("tx-1");
      expect(mockFetch.mock.calls.map((_, i) => sentAt(i))).toEqual([
        { path: "/accounts/warm/balance", method: "GET" },
        { path: "/transactions/tx-1", method: "DELETE" },
        { path: "/accounts", method: "GET" },
        { path: "/transactions/tx-1", method: "DELETE" },
      ]);
    });

    it("a read that answers with an error still shows the 500 was a real rejection", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(unknownError());
      mockFetch.mockReturnValueOnce(jsonResponse({ error: "Forbidden" }, 403));
      await expect(client.deleteTransaction("tx-1")).rejects.toMatchObject({
        code: "server",
      });
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(sentAt(2)).toEqual({ path: "/accounts", method: "GET" });
    });

    it("a write's 500 the read can't settle is not sent a third time", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValue(unknownError());
      await expect(client.deleteTransaction("tx-1")).rejects.toMatchObject({
        code: "server",
      });
      const deletes = mockFetch.mock.calls.filter(
        (_, i) => sentAt(i).method === "DELETE",
      );
      expect(deletes).toHaveLength(2);
    });

    it("a write's clear cold answer is sent again without a read", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(
        jsonResponse(
          {
            error:
              "Error accessing Actual Server, check Actual Server password",
          },
          500,
        ),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" }));
      await client.deleteTransaction("tx-1");
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(sentAt(2)).toEqual({
        path: "/transactions/tx-1",
        method: "DELETE",
      });
    });

    it("a write that loses the network keeps its retry, with no read", async () => {
      fakeBackoffClock();
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(
        Promise.reject(new TypeError("fetch failed")),
      );
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" }));
      await settleThroughBackoff(client.deleteTransaction("tx-1"));
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(sentAt(2)).toEqual({
        path: "/transactions/tx-1",
        method: "DELETE",
      });
    });

    it("a read's 500 is still sent again, with no extra read", async () => {
      fakeBackoffClock();
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(unknownError());
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 700 }));
      expect(await settleThroughBackoff(client.getAccountBalance("a1"))).toBe(
        7,
      );
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(sentAt(2)).toEqual({
        path: "/accounts/a1/balance",
        method: "GET",
      });
    });

    it("a write the wrapper says never ran is sent again", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(noBudget());
      mockFetch.mockReturnValueOnce(jsonResponse({ data: "ok" }));
      await client.deleteTransaction("tx-1");
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(mockFetch.mock.calls[2]![1].method).toBe("DELETE");
    });

    it("does not retry an ordinary client error", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ data: 0 }));
      await client.getAccountBalance("warm");

      mockFetch.mockReturnValueOnce(jsonResponse({ error: "bad id" }, 400));
      await expect(client.getAccountBalance("bad")).rejects.toThrow(/400/);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("treats a cold wrapper's ordinary client error as loaded", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ error: "bad id" }, 400));
      await expect(client.getAccountBalance("bad")).rejects.toThrow(/400/);

      mockFetch.mockReturnValue(new Promise(() => {}));
      void client.getAccountBalance("a1");
      void client.getAccountBalance("a2");
      await new Promise((r) => setTimeout(r, 0));
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
  });

  describe("URL construction", () => {
    it("strips trailing slash from server URL", () => {
      const c = new ActualClient("http://actual.local/", "key", "sync-id");
      mockFetch.mockReturnValueOnce(jsonResponse({ data: [] }));
      c.testConnection();
      const url = mockFetch.mock.calls[0]![0];
      expect(url).not.toContain("//v1");
    });
  });
});
