/**
 * A saved mapping whose account was relabelled: the preview gives the mapping as stored,
 * and a save of that list keeps every entry, one this version can't read included.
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
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import { mappingsWithTypedIds } from "@/lib/pure/sync/account-mapping";
import { syncRouter } from "@/server/routers/sync";

const createTestCaller = createTestCallerFor({ sync: syncRouter });

const mockGetApiConnection = vi.fn();
vi.mock("@/lib/budget-api", () => ({
  getActiveBudgetApi: vi.fn().mockResolvedValue("none"),
  getBudgetAPIClient: vi.fn().mockResolvedValue(null),
  getClientForService: vi.fn().mockResolvedValue(null),
  getApiConnection: (...args: unknown[]) => mockGetApiConnection(...args),
  cacheGet: vi.fn(async (_db: unknown, _service: unknown, key: string) =>
    key === "accounts" ? { data: [], fetchedAt: new Date() } : null,
  ),
}));

describe.each(BUDGET_API_SERVICE_VALUES)(
  "a mapping saved before its account was relabelled (%s)",
  (service) => {
    let test: Awaited<ReturnType<typeof createTestCaller>>;
    let joint: number;
    let shared: number;

    beforeAll(async () => {
      test = await createTestCaller();
      const { db } = test;
      const alex = await seedPerson(db, "Alex");
      const sam = await seedPerson(db, "Sam");
      const ira = { institution: "Acme", accountType: "ira" } as const;
      joint = seedPerformanceAccount(db, {
        ...ira,
        accountLabel: "Joint Rollover IRA (Acme)",
        label: "Rollover",
        ownershipType: "joint",
      });
      shared = seedPerformanceAccount(db, {
        ...ira,
        accountLabel: "Shared IRA (Acme)",
        label: "Shared",
      });
      const row = { ...ira, amount: "1000" };
      seedSnapshot(db, "2025-06-01", [
        { ...row, performanceAccountId: joint },
        { ...row, performanceAccountId: shared, ownerPersonId: alex },
        { ...row, performanceAccountId: shared, ownerPersonId: sam },
      ]);
      db.insert(schema.apiConnections)
        .values({ service, config: { apiKey: "test" } })
        .run();
    });
    afterAll(() => test.cleanup());

    const storedMappings = () =>
      test.db
        .select()
        .from(schema.apiConnections)
        .where(eq(schema.apiConnections.service, service))
        .get()!.accountMappings;

    beforeEach(() => {
      mockGetApiConnection.mockImplementation(async () =>
        test.db
          .select()
          .from(schema.apiConnections)
          .where(eq(schema.apiConnections.service, service))
          .get(),
      );
    });

    const store = (mappings: unknown[]) =>
      test.db
        .update(schema.apiConnections)
        .set({ accountMappings: mappings as never })
        .where(eq(schema.apiConnections.service, service))
        .run();

    const preview = async () => {
      const result = await test.caller.sync.getPreview({ service });
      if (!result.synced) throw new Error("Expected synced:true");
      return result.portfolio;
    };

    it("gives each part's name now, and its name before the label", async () => {
      store([]);
      const { localAccounts } = await preview();
      const names = localAccounts.map((a) => [a.label, a.formerLabel]);
      expect(names.sort()).toEqual([
        ["Alex Shared IRA (Acme)", "Alex IRA (Acme)"],
        ["Joint Rollover IRA (Acme)", "Joint IRA (Acme)"],
        ["Sam Shared IRA (Acme)", "Sam IRA (Acme)"],
      ]);
    });

    it("comes back as stored, and a save keeps it and one this version can't read", async () => {
      const mapping = (id: number, localName: string, remote: string) => ({
        localId: `performance:${id}`,
        localName,
        remoteAccountId: remote,
        syncDirection: "push",
        performanceAccountId: id,
      });
      const stored = [
        mapping(joint, "Joint Old IRA (Acme)", "remote-1"),
        // Its name is the account's before the label.
        {
          ...mapping(shared, "Sam IRA (Acme)", "remote-2"),
          syncDirection: "mirror",
        },
      ];
      store(stored);
      const { existingMappings } = await preview();
      expect(existingMappings).toEqual(stored);

      const result = await test.caller.sync.updateAccountMappings({
        service,
        mappings: mappingsWithTypedIds([...existingMappings]),
      });
      expect(storedMappings()).toEqual(stored);
      expect(result.notes).toEqual([
        "Sam IRA (Acme) is kept as stored: this version of Ledgr can't read its sync setting",
      ]);
    });
  },
);
