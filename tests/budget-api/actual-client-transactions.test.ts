/**
 * ActualClient's transactions: listing, creating, finding and deleting them,
 * and dates after the wrapper's today.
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
  actualTx,
  withNameLists,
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

  describe("getTransactions — an account that won't answer", () => {
    const list = jsonResponse({
      data: [
        { id: "a1", name: "Checking", offbudget: false, closed: false },
        { id: "a2", name: "Savings", offbudget: false, closed: false },
      ],
    });
    const tx = {
      id: "t1",
      date: "2026-01-02",
      amount: -500,
      account: "a1",
      payee: "payee-1",
      cleared: false,
      reconciled: false,
      subtransactions: [],
    };

    it("skips an account that is gone (404) and keeps the rest", async () => {
      mockFetch.mockImplementation(
        withNameLists((url) => {
          if (url.endsWith("/accounts")) return list;
          if (url.includes("/a2/")) return jsonResponse({ error: "no" }, 404);
          return jsonResponse({ data: [tx] });
        }),
      );
      const out = await client.getTransactions("2026-01-01");
      expect(out).toHaveLength(1);
    });

    it("a non-404 failure stops the sync and names the account", async () => {
      mockFetch.mockImplementation(
        withNameLists((url) => {
          if (url.endsWith("/accounts")) return list;
          if (url.includes("/a2/")) return jsonResponse({ error: "no" }, 401);
          return jsonResponse({ data: [tx] });
        }),
      );
      await expect(client.getTransactions("2026-01-01")).rejects.toThrow(
        /transactions for Savings — nothing was synced/,
      );
    });

    it("a network failure stops the sync too", async () => {
      mockFetch.mockImplementation(
        withNameLists((url) => {
          if (url.endsWith("/accounts")) return list;
          if (url.includes("/a2/"))
            return Promise.reject(new TypeError("fetch failed"));
          return jsonResponse({ data: [tx] });
        }),
      );
      fakeBackoffClock();
      const done = expect(client.getTransactions("2026-01-01")).rejects.toThrow(
        /Savings/,
      );
      await settleThroughBackoff(done);
    });
  });

  describe("findCreatedTransaction", () => {
    const tx = {
      importKey: "push-1",
      accountId: "acct-1",
      date: "2026-01-20",
      amount: -50,
      payeeName: "Store",
      memo: "Test",
    };

    it("finds the transaction createTransaction posted, by its imported_id, on that day only", async () => {
      let sentImportedId = "";
      mockFetch.mockImplementationOnce(
        async (_url: string, init: RequestInit) => {
          sentImportedId = JSON.parse(init.body as string).transaction
            .imported_id;
          return jsonResponse({ message: "ok" });
        },
      );
      mockFetch.mockImplementation(async () =>
        jsonResponse({
          data: [
            actualTx({ id: "other", imported_id: "ledgr:else" }),
            actualTx({ id: "posted", imported_id: sentImportedId }),
          ],
        }),
      );
      await client.createTransaction(tx);
      expect(await client.findCreatedTransaction(tx)).toBe("posted");
      const listUrl = mockFetch.mock.calls.at(-1)![0] as string;
      expect(listUrl).toContain("since_date=2026-01-20&until_date=2026-01-20");
    });

    it("null when nothing carries its imported_id", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [actualTx({ id: "other", imported_id: "ledgr:else" })],
        }),
      );
      expect(await client.findCreatedTransaction(tx)).toBeNull();
    });
  });

  describe("createTransaction", () => {
    // Real response is `{"message":"ok"}` — confirmed LIVE against a
    // deployed actual-http-api instance, both with and without imported_id
    // set. It never returns the created transaction's id, so the client
    // looks it back up by its own deterministic imported_id immediately
    // after POSTing — that's what these mocks exercise (POST, then a GET
    // whose data includes the newly "created" row).
    it("sends correctly formatted payload in cents, nested under `transaction`", async () => {
      let sentImportedId = "";
      mockFetch.mockImplementationOnce(
        async (_url: string, init: RequestInit) => {
          sentImportedId = JSON.parse(init.body as string).transaction
            .imported_id;
          return jsonResponse({ message: "ok" });
        },
      );
      mockFetch.mockImplementationOnce(async () =>
        jsonResponse({
          data: [
            {
              id: "new-tx",
              account: "acct-1",
              date: "2026-01-20",
              amount: -5000,
              cleared: true,
              reconciled: false,
              subtransactions: [],
              imported_id: sentImportedId,
            },
          ],
        }),
      );

      await client.createTransaction({
        importKey: "push-1",
        accountId: "acct-1",
        date: "2026-01-20",
        amount: -50,
        payeeName: "Store",
        memo: "Test",
        cleared: true,
      });
      const postBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(postBody.transaction.account).toBe("acct-1");
      expect(postBody.transaction.amount).toBe(-5000); // dollars → cents
      expect(postBody.transaction.cleared).toBe(true);
    });

    it("looks the transaction up by imported_id and returns its real id, not the POST response", async () => {
      const importedIdCapture: { value?: string } = {};
      mockFetch.mockImplementationOnce(
        async (_url: string, init: RequestInit) => {
          importedIdCapture.value = JSON.parse(
            init.body as string,
          ).transaction.imported_id;
          return jsonResponse({ message: "ok" });
        },
      );
      mockFetch.mockImplementationOnce(async () =>
        jsonResponse({
          data: [
            {
              id: "real-tx-id",
              account: "acct-1",
              date: "2026-01-20",
              amount: -5000,
              cleared: true,
              reconciled: false,
              subtransactions: [],
              imported_id: importedIdCapture.value,
            },
          ],
        }),
      );
      const id = await client.createTransaction({
        importKey: "push-1",
        accountId: "acct-1",
        date: "2026-01-20",
        amount: -50,
        payeeName: "Store",
        memo: "Test",
        cleared: true,
      });
      expect(id).toBe("real-tx-id");
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[1]![0]).toContain(
        "/accounts/acct-1/transactions?since_date=2026-01-20",
      );
    });

    it("throws when the created transaction can't be found back by imported_id", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({ message: "ok" })); // POST
      mockFetch.mockReturnValueOnce(jsonResponse({ data: [] })); // GET — nothing found
      await expect(
        client.createTransaction({
          importKey: "push-1",
          accountId: "acct-1",
          date: "2026-01-20",
          amount: -50,
          payeeName: "Store",
          memo: "Test",
          cleared: true,
        }),
      ).rejects.toBeInstanceOf(BudgetApiError);
    });

    it("includes a deterministic ledgr-prefixed imported_id (M20)", async () => {
      const capture: string[] = [];
      const fakeLookup = () =>
        jsonResponse({
          data: [
            {
              id: "tx-x",
              account: "acct-1",
              date: "2026-01-20",
              amount: -5000,
              cleared: true,
              reconciled: false,
              subtransactions: [],
              imported_id: capture[capture.length - 1],
            },
          ],
        });
      mockFetch.mockImplementationOnce(
        async (_url: string, init: RequestInit) => {
          capture.push(JSON.parse(init.body as string).transaction.imported_id);
          return jsonResponse({ message: "ok" });
        },
      );
      mockFetch.mockImplementationOnce(fakeLookup);
      mockFetch.mockImplementationOnce(
        async (_url: string, init: RequestInit) => {
          capture.push(JSON.parse(init.body as string).transaction.imported_id);
          return jsonResponse({ message: "ok" });
        },
      );
      mockFetch.mockImplementationOnce(fakeLookup);

      const payload = {
        importKey: "push-1",
        accountId: "acct-1",
        date: "2026-01-20",
        amount: -50,
        payeeName: "Store",
        memo: "Test",
        cleared: true,
      } as const;
      await client.createTransaction(payload);
      await client.createTransaction(payload);
      expect(capture[0]).toMatch(/^ledgr:/);
      expect(capture[0]).toBe(capture[1]);
    });

    it("sends reconciled: true and derives cleared: true, even if cleared wasn't set", async () => {
      let sentImportedId = "";
      mockFetch.mockImplementationOnce(
        async (_url: string, init: RequestInit) => {
          sentImportedId = JSON.parse(init.body as string).transaction
            .imported_id;
          return jsonResponse({ message: "ok" });
        },
      );
      mockFetch.mockImplementationOnce(async () =>
        jsonResponse({
          data: [
            {
              id: "tx-recon",
              account: "acct-1",
              date: "2026-01-20",
              amount: -5000,
              cleared: true,
              reconciled: true,
              subtransactions: [],
              imported_id: sentImportedId,
            },
          ],
        }),
      );
      await client.createTransaction({
        importKey: "push-1",
        accountId: "acct-1",
        date: "2026-01-20",
        amount: -50,
        reconciled: true,
      });
      const postBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(postBody.transaction.reconciled).toBe(true);
      expect(postBody.transaction.cleared).toBe(true);
    });
  });

  describe("getTransactions", () => {
    const accounts = {
      data: [
        { id: "a1", name: "Checking", offbudget: false, closed: false },
        { id: "a-sav", name: "Savings", offbudget: false, closed: false },
        { id: "a2", name: "Old Savings", offbudget: false, closed: true },
      ],
    };
    /** The wrapper: `byAccount` lists each account's transactions. */
    function wrapper(
      byAccount: Record<string, unknown[]>,
      lists?: { categories?: unknown; payees?: unknown },
    ) {
      mockFetch.mockImplementation(
        withNameLists((url) => {
          if (url.endsWith("/accounts")) return jsonResponse(accounts);
          const id = url.match(/\/accounts\/([^/]+)\/transactions/)?.[1];
          if (id) return jsonResponse({ data: byAccount[id] ?? [] });
          throw new Error(`unexpected ${url}`);
        }, lists),
      );
    }
    const paths = () =>
      mockFetch.mock.calls.map(([url]) =>
        new URL(url as string).pathname.replace(/^.*sync-id-123/, ""),
      );

    it("aggregates transactions across every account, closed included", async () => {
      wrapper({
        a1: [
          actualTx({
            id: "tx-1",
            account: "a1",
            date: "2026-01-10",
            payee: "p1",
            notes: "test",
            cleared: true,
          }),
        ],
        // Spending posted before the account was closed is still spending.
        a2: [actualTx({ id: "tx-2", account: "a2", date: "2026-01-12" })],
      });
      const txs = await client.getTransactions("2026-01-01");
      expect(paths()).toContain("/accounts/a2/transactions");
      expect(txs).toHaveLength(2);
      expect(txs[0]).toMatchObject({
        id: "tx-1",
        accountId: "a1",
        accountName: "Checking",
        amount: -50,
      });
      expect(txs[1]).toMatchObject({
        id: "tx-2",
        accountId: "a2",
        accountName: "Old Savings",
      });
    });

    it("names each category and payee from the lists, read once per call", async () => {
      wrapper({
        a1: [
          actualTx({ id: "t1", category: "groceries", payee: "p1" }),
          actualTx({ id: "t2", category: null, payee: null }),
          actualTx({ id: "t4", category: null, payee: "p-imported" }),
        ],
        "a-sav": [actualTx({ id: "t3", account: "a-sav", payee: "p-xfer" })],
      });
      const txs = await client.getTransactions("2026-01-01");
      expect(
        txs.map((t) => [t.id, t.categoryName, t.payeeName, t.accountName]),
      ).toEqual([
        ["t1", "Groceries", "Store", "Checking"],
        ["t2", null, null, "Checking"],
        // A payee Actual holds without a name has none here either.
        ["t4", null, null, "Checking"],
        // A transfer payee has no name of its own: its account's name.
        ["t3", null, "Checking", "Savings"],
      ]);
      expect(paths().filter((p) => p === "/categories")).toHaveLength(1);
      expect(paths().filter((p) => p === "/payees")).toHaveLength(1);
    });

    it("an id missing from a list gives no name, never the id", async () => {
      wrapper({
        a1: [actualTx({ category: "deleted-cat", payee: "deleted-payee" })],
      });
      const [tx] = await client.getTransactions("2026-01-01");
      expect(tx).toMatchObject({
        categoryId: "deleted-cat",
        categoryName: null,
        payeeName: null,
      });
    });

    it("a split keeps its own category and carries its live parts, named", async () => {
      wrapper({
        a1: [
          actualTx({
            id: "tx-2",
            date: "2026-02-05",
            amount: -14010,
            category: "utilities",
            cleared: true,
            subtransactions: [
              {
                amount: -9010,
                category: "water",
                notes: null,
                tombstone: false,
              },
              {
                amount: -5000,
                category: "trash",
                notes: "trash",
                tombstone: false,
              },
              { amount: -100, category: "x", tombstone: true },
            ],
          }),
        ],
      });
      const [tx] = await client.getTransactions("2026-01-01");
      expect(tx!.categoryId).toBe("utilities");
      expect(tx!.categoryName).toBe("Utilities");
      expect(tx!.subtransactions).toEqual([
        {
          categoryId: "water",
          categoryName: "Water",
          amount: -90.1,
          memo: null,
        },
        {
          categoryId: "trash",
          categoryName: "Trash",
          amount: -50,
          memo: "trash",
        },
      ]);
    });

    it.each([
      [
        "categories",
        { categories: { data: [{ id: "c1", title: "Food" }] } },
        "data.0.name",
      ],
      ["payees", { payees: { payees: [] } }, "data"],
    ])(
      "a bad %s list is bad-response, before any transaction is read",
      async (_name, lists, field) => {
        wrapper({ a1: [actualTx()] }, lists);
        await expect(
          client.getTransactions("2026-01-01"),
        ).rejects.toMatchObject({
          code: "bad-response",
          service: "Actual",
          field,
        });
        expect(paths()).not.toContain("/accounts/a1/transactions");
      },
    );
  });

  describe("deleteTransaction", () => {
    it("sends a DELETE to /transactions/:id", async () => {
      mockFetch.mockReturnValueOnce(jsonResponse({}));
      await client.deleteTransaction("tx-1");
      const [url, init] = mockFetch.mock.calls[0]!;
      expect(url).toContain("/transactions/tx-1");
      expect(init.method).toBe("DELETE");
    });
  });

  describe("getAccountTransactions", () => {
    it("fetches + maps transactions for a specific account", async () => {
      mockFetch.mockReturnValueOnce(
        jsonResponse({
          data: [
            {
              id: "tx-2",
              account: "a1",
              date: "2026-01-15",
              amount: -2500,
              payee: "p1",
              notes: null,
              cleared: false,
              reconciled: false,
              subtransactions: [],
            },
          ],
        }),
      );
      const txs = await client.getAccountTransactions("a1", "2026-01-01");
      expect(txs).toHaveLength(1);
      expect(txs[0]!.amount).toBe(-25);
      expect(txs[0]!.cleared).toBe(false);
      // Matched on its memo only: no name lists are read.
      expect(txs[0]!.payeeName).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});

describe("ActualClient with dates after the wrapper's today", () => {
  // A stand-in that behaves as the real wrapper does (actual-http-api
  // 26.10.0): a transaction list ends at the wrapper's own today unless
  // until_date is sent, and a balance counts every transaction up to
  // cutoff_date (inclusive) or, without it, up to that today.
  const WRAPPER_TODAY = "2026-11-02";
  type Row = {
    id: string;
    account: string;
    date: string;
    amount: number;
    imported_id?: string;
  };
  let rows: Row[];
  let client: ActualClient;

  beforeEach(() => {
    mockFetch.mockReset();
    resetActualWrapperGates();
    rows = [
      {
        id: "opening",
        account: "acct-1",
        date: "2026-10-01",
        amount: 5_000_000,
      },
      { id: "later", account: "acct-1", date: "2026-11-03", amount: -333 },
    ];
    client = new ActualClient(
      "http://actual.local",
      "test-api-key",
      "sync-id-123",
    );
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const m = u.pathname.match(
        /\/accounts\/([^/]+)\/(transactions|balance)$/,
      );
      if (m?.[2] === "transactions" && init?.method === "POST") {
        const t = JSON.parse(init.body as string).transaction;
        rows.push({
          id: `tx-${rows.length}`,
          account: m[1]!,
          date: t.date,
          amount: t.amount,
          imported_id: t.imported_id,
        });
        return jsonResponse({ message: "ok" });
      }
      if (m?.[2] === "transactions") {
        const since = u.searchParams.get("since_date")!;
        const until = u.searchParams.get("until_date") ?? WRAPPER_TODAY;
        return jsonResponse({
          data: rows
            .filter(
              (r) => r.account === m[1] && r.date >= since && r.date <= until,
            )
            .map((r) => ({
              ...r,
              cleared: true,
              reconciled: false,
              subtransactions: [],
            })),
        });
      }
      if (m?.[2] === "balance") {
        const cutoff = u.searchParams.get("cutoff_date") ?? WRAPPER_TODAY;
        return jsonResponse({
          data: rows
            .filter((r) => r.account === m[1] && r.date <= cutoff)
            .reduce((s, r) => s + r.amount, 0),
        });
      }
      if (u.pathname.endsWith("/categories") || u.pathname.endsWith("/payees"))
        return jsonResponse({ data: [] });
      if (u.pathname.endsWith("/accounts"))
        return jsonResponse({
          data: [
            { id: "acct-1", name: "Roth", offbudget: true, closed: false },
          ],
        });
      throw new Error(`unexpected ${init?.method ?? "GET"} ${u.pathname}`);
    });
  });

  it("finds back a transaction it wrote dated after the wrapper's today", async () => {
    // A snapshot ahead of the wrapper's clock: the read-back used to miss
    // it, report a failure with the adjustment posted, and post again on
    // every retry.
    const id = await client.createTransaction({
      importKey: "push-1",
      accountId: "acct-1",
      date: "2026-12-15",
      amount: 10_000,
      payeeName: "Portfolio Sync",
      memo: "snapshot:7",
      cleared: true,
    });
    expect(id).toBe("tx-2");
  });

  it("lists transactions dated after the wrapper's today", async () => {
    const own = await client.getAccountTransactions("acct-1", "2026-01-01");
    expect(own.map((t) => t.id)).toEqual(["opening", "later"]);
    const all = await client.getTransactions("2026-01-01");
    expect(all.map((t) => t.id)).toEqual(["opening", "later"]);
  });

  it("reads a balance as of a date, whatever the wrapper's today is", async () => {
    expect(await client.getAccountBalance("acct-1", "2026-11-02")).toBe(50_000);
    expect(await client.getAccountBalance("acct-1", "2026-11-03")).toBe(
      49_996.67,
    );
    // Without a date: up to the wrapper's today.
    expect(await client.getAccountBalance("acct-1")).toBe(50_000);
  });
});
