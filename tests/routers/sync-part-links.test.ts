/**
 * What a snapshot push posts to each linked budget account: the parts linked to
 * it, each once, and the same figure the preview shows for them.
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
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import type { AccountMapping } from "@/lib/db/schema";
import { mappedAccounts } from "@/lib/utils/mapped-accounts";
import { brokerageRouter } from "@/server/routers/brokerage";
import { netWorthRouter } from "@/server/routers/net-worth";
import { syncRouter } from "@/server/routers/sync";

const createTestCaller = createTestCallerFor({
  sync: syncRouter,
  netWorth: netWorthRouter,
  brokerage: brokerageRouter,
});

const app = vi.hoisted(() => ({
  service: "none",
  mappings: [] as unknown[],
  posted: new Map<string, number>(),
  /** What the budget app's accounts hold, for a pull. */
  balances: [] as { id: string; balance: number }[],
}));

vi.mock("@/lib/budget-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getActiveBudgetApi: vi.fn(async () => app.service),
  getApiConnection: vi.fn(async () => ({ accountMappings: app.mappings })),
  cacheGet: vi.fn(async (_db: unknown, _service: unknown, key: string) =>
    key === "accounts" ? { data: app.balances, fetchedAt: new Date() } : null,
  ),
  getClientForService: vi.fn(async () => ({
    getAccountTransactions: async () => [],
    getAccountBalance: async () => 0,
    deleteTransaction: async () => undefined,
    findCreatedTransaction: async () => null,
    createTransaction: async (t: { accountId: string; amount: number }) => {
      app.posted.set(t.accountId, t.amount);
      return `tx-${t.accountId}`;
    },
  })),
}));

describe.each(BUDGET_API_SERVICE_VALUES)(
  "linked parts pushed to %s",
  (name) => {
    let test: Awaited<ReturnType<typeof createTestCaller>>;
    let shared: number;
    let own: number;
    let alex: number;
    let sam: number;
    let snapshotId: number;

    beforeAll(async () => {
      test = await createTestCaller();
      const { db } = test;
      alex = await seedPerson(db, "Alex");
      sam = await seedPerson(db, "Sam");
      const ira = { institution: "Acme", accountType: "ira" } as const;
      shared = seedPerformanceAccount(db, {
        ...ira,
        accountLabel: "Shared IRA",
      });
      own = seedPerformanceAccount(db, {
        institution: "Acme",
        accountLabel: "Alex 401k (Acme)",
        ownerPersonId: alex,
      });
      const part = { ...ira, performanceAccountId: shared };
      // Alex's part has two tax types: $30,000 in all. Sam's is $20,000.
      snapshotId = seedSnapshot(db, "2026-06-01", [
        { ...part, ownerPersonId: alex, amount: "25000" },
        { ...part, ownerPersonId: alex, amount: "5000", taxType: "taxFree" },
        { ...part, ownerPersonId: sam, amount: "20000" },
        {
          performanceAccountId: own,
          institution: "Acme",
          ownerPersonId: alex,
          amount: "7000",
        },
      ]);
    });
    afterAll(() => test.cleanup());

    beforeEach(() => {
      app.service = name;
      app.posted.clear();
      app.balances = [];
    });

    const link = (
      performanceAccountId: number,
      localName: string,
      remoteAccountId: string,
      extra: Partial<AccountMapping> = {},
    ): AccountMapping => ({
      localId: `performance:${performanceAccountId}`,
      localName,
      remoteAccountId,
      syncDirection: "push",
      performanceAccountId,
      ...extra,
    });
    const ALEX = "Alex IRA (Acme)";
    const SAM = "Sam IRA (Acme)";

    /** Posts the snapshot; what each budget account was sent, and what the
     *  preview shows for the accounts linked to it. */
    async function push(mappings: AccountMapping[]) {
      app.mappings = mappings;
      const preview = await test.caller.sync.getPreview({
        service: name,
      });
      if (!preview.synced) throw new Error("Expected synced:true");
      const accounts = preview.portfolio.localAccounts.map((a) => ({
        ...a,
        localId: `performance:${a.performanceAccountId}`,
      }));
      const shown: Record<string, number> = {};
      for (const remote of new Set(mappings.map((m) => m.remoteAccountId))) {
        const linked = new Set(
          mappings
            .filter((m) => m.remoteAccountId === remote)
            .flatMap((m) => mappedAccounts(m, accounts)),
        );
        if (linked.size > 0)
          shown[remote] = [...linked].reduce((sum, a) => sum + a.balance, 0);
      }
      await test.caller.sync.resyncPortfolioPush({ snapshotId });
      return { posted: Object.fromEntries(app.posted), shown };
    }

    it.each([
      ["saved with its owner", true],
      ["saved by name only", false],
    ])(
      "each of two budget accounts gets its own part, %s",
      async (_, byOwner) => {
        const owner = (id: number) => (byOwner ? { ownerPersonId: id } : {});
        const { posted, shown } = await push([
          link(shared, ALEX, "r-alex", owner(alex)),
          link(shared, SAM, "r-sam", owner(sam)),
        ]);
        expect(posted).toEqual({ "r-alex": 30000, "r-sam": 20000 });
        expect(posted).toEqual(shown);
      },
    );

    it("one part linked and one not: only the linked part is sent", async () => {
      const { posted, shown } = await push([link(shared, SAM, "r-sam")]);
      expect(posted).toEqual({ "r-sam": 20000 });
      expect(posted).toEqual(shown);
    });

    it("all parts linked to one budget account: the whole balance, once", async () => {
      const { posted, shown } = await push([
        link(shared, ALEX, "r-one"),
        link(shared, SAM, "r-one"),
      ]);
      expect(posted).toEqual({ "r-one": 50000 });
      expect(posted).toEqual(shown);
    });

    it("a part and another account linked to one budget account add up", async () => {
      const { posted, shown } = await push([
        link(shared, SAM, "r-one", { ownerPersonId: sam }),
        link(own, "Alex 401k (Acme)", "r-one"),
      ]);
      expect(posted).toEqual({ "r-one": 27000 });
      expect(posted).toEqual(shown);
    });

    it("a part's owner decides, whatever name the link was saved under", async () => {
      const { posted, shown } = await push([
        link(shared, "Samantha IRA (Acme)", "r-sam", { ownerPersonId: sam }),
        link(shared, SAM, "r-alex", { ownerPersonId: alex }),
      ]);
      expect(posted).toEqual({ "r-sam": 20000, "r-alex": 30000 });
      expect(posted).toEqual(shown);
    });

    it("an older link whose name fits no part sends the whole account to its one budget account", async () => {
      const { posted, shown } = await push([link(shared, "Old IRA", "r-one")]);
      expect(posted).toEqual({ "r-one": 50000 });
      expect(posted).toEqual(shown);
    });

    it("older links that fit no part and go to two budget accounts send nothing, and say why", async () => {
      await expect(
        push([
          link(own, "Alex 401k (Acme)", "r-own"),
          link(shared, "Old Alex IRA", "r-alex"),
          link(shared, "Old Sam IRA", "r-sam"),
        ]),
      ).rejects.toThrow(
        /^Nothing was sent\. .*gets the money in Old Alex IRA\./,
      );
      expect(app.posted.size).toBe(0);
    });

    it("older links of two owners send nothing when only one owner's part is left", async () => {
      await expect(
        push([
          link(own, "Alex 401k (Acme)", "r-alex"),
          link(own, "Sam 401k (Acme)", "r-sam"),
        ]),
      ).rejects.toThrow(/^Nothing was sent\./);
      expect(app.posted.size).toBe(0);
    });

    it("a part or an account no longer held is left alone, never sent as $0", async () => {
      const { posted, shown } = await push([
        link(shared, ALEX, "r-one", { ownerPersonId: alex }),
        link(shared, SAM, "r-one", { ownerPersonId: sam }),
        link(shared, "Pat IRA (Acme)", "r-pat", { ownerPersonId: 9999 }),
        link(9999, "Closed", "r-closed"),
      ]);
      expect(posted).toEqual({ "r-one": 50000 });
      expect(posted).toEqual(shown);
    });

    it("a link whose owner has no part sends nothing while another part is linked nowhere: it can be the same part", async () => {
      await expect(
        push([
          link(shared, ALEX, "r-one", { ownerPersonId: alex }),
          link(shared, "Pat IRA (Acme)", "r-one", { ownerPersonId: 9999 }),
        ]),
      ).rejects.toThrow(/gets the money in Pat IRA \(Acme\)\./);
      expect(app.posted.size).toBe(0);
    });

    it("the Brokerage summary takes a budget account's balance only where it holds the whole account", async () => {
      const pulled = { syncDirection: "both" } as const;
      app.balances = [{ id: "r-one", balance: 21000 }];
      const resolved = async (mappings: AccountMapping[]) => {
        app.mappings = mappings;
        const { apiBalances } = await test.caller.brokerage.computeSummary();
        return apiBalances.find((a) => a.performanceAccountId === shared)
          ?.resolvedBalance;
      };
      expect(await resolved([link(shared, SAM, "r-one", pulled)])).toBe(50000);
      expect(
        await resolved([
          link(shared, ALEX, "r-one", pulled),
          link(shared, SAM, "r-one", pulled),
        ]),
      ).toBe(21000);
    });

    it("the Brokerage summary shares a budget account's balance out over the accounts linked to it", async () => {
      const pulled = { syncDirection: "both" } as const;
      const resolved = async (mappings: AccountMapping[]) => {
        app.mappings = mappings;
        const { apiBalances } = await test.caller.brokerage.computeSummary();
        return [shared, own].map((id) => {
          const row = apiBalances.find((a) => a.performanceAccountId === id);
          return [row?.resolvedBalance, row?.source];
        });
      };
      // The snapshot holds $50,000 and $7,000.
      app.balances = [
        { id: "r-one", balance: 28500 },
        { id: "r-two", balance: 26000 },
      ];
      const both = [
        link(shared, ALEX, "r-one", pulled),
        link(shared, SAM, "r-one", pulled),
      ];
      const ownLink = link(own, "Alex 401k (Acme)", "r-one", pulled);
      expect(await resolved([...both, ownLink])).toEqual([
        [25000, "api"],
        [3500, "api"],
      ]);
      // Two budget accounts pull into one account: neither balance is taken.
      expect(
        await resolved([ownLink, { ...ownLink, remoteAccountId: "r-two" }]),
      ).toEqual([
        [50000, "snapshot"],
        [7000, "snapshot"],
      ]);
      // Each part from its own budget account: the account is their sum.
      expect(
        await resolved([both[0]!, { ...both[1]!, remoteAccountId: "r-two" }]),
      ).toEqual([
        [54500, "api"],
        [7000, "snapshot"],
      ]);
    });

    it("an account whose only part has a new owner sends nothing until it's linked again", async () => {
      await expect(
        push([
          link(own, "Sam 401k (Acme)", "r-own", { ownerPersonId: sam }),
          link(shared, SAM, "r-sam"),
        ]),
      ).rejects.toThrow(/gets the money in Sam 401k \(Acme\)\./);
      expect(app.posted.size).toBe(0);
    });

    const pulls = { syncDirection: "both" } as const;
    it.each([
      {
        what: "a link of one part changes that part only",
        date: "2026-07-01",
        links: () => [link(shared, SAM, "r-one", pulls)],
        balance: 21000,
        expected: [30000, 21000],
      },
      {
        what: "each part, linked by its owner to its own budget account, takes that account's balance",
        date: "2026-07-06",
        links: () => [
          link(shared, ALEX, "r-one", { ...pulls, ownerPersonId: alex }),
          link(shared, SAM, "r-two", { ...pulls, ownerPersonId: sam }),
        ],
        balance: 31000,
        expected: [31000, 45000],
        sent: { "r-one": 31000, "r-two": 45000 },
      },
      {
        what: "links saved without an owner tell the two parts by name",
        date: "2026-07-07",
        links: () => [
          link(shared, ALEX, "r-one", pulls),
          link(shared, SAM, "r-two", pulls),
        ],
        balance: 31000,
        expected: [31000, 45000],
        sent: { "r-one": 31000, "r-two": 45000 },
      },
      {
        what: "links to two budget accounts whose saved names fit no part leave both parts as typed, and send nothing",
        date: "2026-07-08",
        links: () => [
          link(shared, "Old Alex IRA", "r-one", pulls),
          link(shared, "Old Sam IRA", "r-two", pulls),
        ],
        balance: 31000,
        expected: [30000, 20000],
        sent: {},
      },
      {
        what: "links of both parts to one budget account share its balance",
        date: "2026-07-02",
        links: () => [
          link(shared, ALEX, "r-one", pulls),
          link(shared, SAM, "r-one", pulls),
        ],
        balance: 40000,
        expected: [24000, 16000],
      },
      {
        what: "a part that is only pushed to that budget account takes its share",
        date: "2026-07-03",
        links: () => [
          link(shared, ALEX, "r-one", pulls),
          link(shared, SAM, "r-one"),
        ],
        balance: 40000,
        expected: [24000, 16000],
      },
      {
        what: "a part two budget accounts pull into keeps the typed balance, and nothing is sent",
        date: "2026-07-04",
        links: () => [
          link(shared, SAM, "r-one", pulls),
          link(shared, SAM, "r-two", pulls),
        ],
        balance: 21000,
        expected: [30000, 20000],
        sent: {},
      },
      {
        what: "a link whose owner has no part, beside a part linked nowhere, changes nothing",
        date: "2026-07-05",
        links: () => [
          link(shared, ALEX, "r-one", { ...pulls, ownerPersonId: alex }),
          link(shared, "Pat IRA (Acme)", "r-one", {
            ...pulls,
            ownerPersonId: 9999,
          }),
        ],
        balance: 50000,
        expected: [30000, 20000],
        sent: {},
      },
    ])(
      "a new snapshot with stored links that also pull: $what",
      async ({ date: snapshotDate, links, balance, expected, sent }) => {
        app.mappings = links();
        app.balances = [
          { id: "r-one", balance },
          { id: "r-two", balance: 45000 },
        ];
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(`${snapshotDate}T12:00:00`));
        try {
          const row = {
            institution: "Acme",
            taxType: "preTax",
            accountType: "ira",
            performanceAccountId: shared,
          } as const;
          await test.caller.netWorth.portfolioSnapshots.create({
            snapshotDate,
            accounts: [
              { ...row, amount: "30000", ownerPersonId: alex },
              { ...row, amount: "20000", ownerPersonId: sam },
            ],
          });
        } finally {
          vi.useRealTimers();
        }
        const [created] = test.db
          .select()
          .from(schema.portfolioSnapshots)
          .where(eq(schema.portfolioSnapshots.snapshotDate, snapshotDate))
          .all();
        const held = test.db
          .select()
          .from(schema.portfolioAccounts)
          .where(eq(schema.portfolioAccounts.snapshotId, created!.id))
          .all();
        expect(
          held.map((a) => [a.ownerPersonId, Number(a.amount)]).sort(),
        ).toEqual([
          [alex, expected[0]],
          [sam, expected[1]],
        ]);
        expect(Object.fromEntries(app.posted)).toEqual(
          sent ?? { "r-one": balance },
        );
      },
    );
  },
);
