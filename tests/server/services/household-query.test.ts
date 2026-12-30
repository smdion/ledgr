/**
 * The chat's query (server/services/household-query): one SELECT over throwaway copies of an
 * allow-list of tables, in a process that can reach nothing else. The budget app's totals are
 * added up by hand from tests/fixtures/budget-app.ts.
 */
import "../../routers/setup-mocks";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveAnthropicConnection } from "@/lib/anthropic/connection";
import type { BudgetApiService } from "@/lib/config/budget-apps";
import * as schema from "@/lib/db/schema-sqlite";
import { createReadMemo } from "@/server/data/request-scope";
import { upsertSetting } from "@/server/data/settings";
import { seedDevDatabase } from "@/server/services/demo/dev-seed";
import {
  inTurn,
  runInSandbox,
} from "@/server/services/household-query/sandbox";
import { SANDBOX_FLAGS } from "@/server/services/household-query/sandbox-script";
import { createCallerFactory } from "@/server/trpc";
import { chatRouter } from "@/server/routers/chat";
import {
  breakBudgetApp,
  entry,
  MEMO,
  seedBudgetApp,
  slowBudgetApp,
  type Entry,
} from "../../fixtures/budget-app";
import {
  adminSession,
  createViewerSessionWithPermissions,
  TEST_NOW,
  viewerSession,
} from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";

const TABLES = [
  {
    name: "debts",
    columns: ["name", "balance"],
    rows: [
      ["Car", 9000],
      ["Card", null],
    ],
  },
];

describe("the sandbox", () => {
  const run = (sql: string) => runInSandbox(TABLES, sql);

  it("answers a SELECT, a missing value as null", async () => {
    expect(await run("select name, balance * 2 as twice from debts")).toEqual({
      columns: ["name", "twice"],
      rows: [
        ["Car", 18000],
        ["Card", null],
      ],
      more: false,
    });
  });

  it.each([
    "insert into debts values ('x', 1)",
    "update debts set balance = 0",
    "delete from debts",
    "drop table debts",
    "create table t (a)",
    "create temp table t (a)",
    "attach database '/etc/passwd' as other",
    "vacuum into '/tmp/copy.db'",
    "pragma database_list",
    "select * from pragma_database_list",
    "select load_extension('/tmp/x.so')",
    "select readfile('/etc/passwd')",
    "select 1; select 2",
    "select 1; delete from debts",
    "select * from local_admins",
  ])("refuses %s", async (sql) => {
    expect(await run(sql)).toEqual({ error: expect.any(String) });
  });

  it("runs where no file, program, connection or name lookup is allowed", () => {
    const probe = `
      const tried = {};
      const attempt = (name, act) => {
        try { act(); tried[name] = "allowed"; } catch (error) { tried[name] = error.code; }
      };
      const { DatabaseSync } = require("node:sqlite");
      attempt("read", () => require("fs").readFileSync("/etc/hostname"));
      attempt("write", () => require("fs").writeFileSync("/tmp/ledgr-probe", "x"));
      attempt("database", () => new DatabaseSync("/tmp/ledgr-probe.db"));
      attempt("program", () => require("child_process").spawnSync("ls"));
      attempt("thread", () => new (require("worker_threads").Worker)("1", { eval: true }));
      require("net").connect(9, "127.0.0.1").on("error", (error) => {
        tried.connection = error.code;
        require("dns").lookup("example.com", (failed) => {
          tried.lookup = failed && failed.code;
          process.stdout.write(JSON.stringify(tried));
        });
      });`;
    const { stdout } = spawnSync(
      process.execPath,
      [...SANDBOX_FLAGS, "-e", probe],
      { env: { NODE_ENV: "production" }, encoding: "utf8" },
    );
    const denied = "ERR_ACCESS_DENIED";
    expect(JSON.parse(stdout)).toEqual({
      read: denied,
      write: denied,
      database: denied,
      program: denied,
      thread: denied,
      connection: denied,
      lookup: denied,
    });
  });

  it("allows a trailing semicolon and a comment", async () => {
    expect(await run("select 1 as one; -- done")).toMatchObject({
      rows: [[1]],
    });
  });

  it("stops a query that never ends, and one too big for memory", async () => {
    const forever =
      "with recursive n(i) as (select 1 union all select i + 1 from n) select count(*) from n";
    expect(await run(forever)).toEqual({
      error: expect.stringMatching(/stopped/),
    });
    expect(await run("select length(zeroblob(900000000))")).toEqual({
      error: expect.any(String),
    });
  }, 20_000);

  it("runs one at a time, a failed one not stopping the next, and turns away past 50", async () => {
    let open = 0;
    const work = async () => {
      open++;
      expect(open).toBe(1);
      await new Promise((resolve) => setImmediate(resolve));
      open--;
      return "done";
    };
    const failed = inTurn(() => Promise.reject(new Error("no table")));
    const settled = Promise.allSettled([failed]);
    const rest = Array.from({ length: 49 }, () => inTurn(work));
    expect(await inTurn(work)).toEqual({
      error: expect.stringMatching(/Too many/),
    });
    expect(await settled).toMatchObject([{ status: "rejected" }]);
    expect(new Set(await Promise.all(rest))).toEqual(new Set(["done"]));
    expect(await inTurn(work)).toBe("done");
  });

  it("sends at most 200 rows and says there are more", async () => {
    const result = await run(
      "with recursive n(i) as (select 1 union all select i + 1 from n where i < 500) select i from n",
    );
    expect(result).toMatchObject({ more: true });
    expect("rows" in result && result.rows.length).toBe(200);
  });
});

const KEY = "sk-invented-chat-key-0004";
let harness: Awaited<ReturnType<typeof createTestCaller>>;
afterEach(() => {
  // The sandbox tests open no household.
  harness?.cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A household with the chat on, and `service`'s made-up budget app unless null. */
async function open(
  session = viewerSession,
  service: BudgetApiService | null = "ynab",
  more: Entry[] = [],
) {
  harness = await createTestCaller(session);
  await seedDevDatabase(harness.rawDb, "dual-income-family", TEST_NOW);
  await saveAnthropicConnection(harness.rawDb, KEY);
  if (service) await seedBudgetApp(harness.rawDb, service, more);
  return harness.caller;
}
function rowsOf(result: object) {
  if (!("rows" in result)) throw new Error(JSON.stringify(result));
  return result.rows;
}

describe("who may query", () => {
  const ask = { sql: "select 1" };

  it("nobody where the chat is off or has no key", async () => {
    const caller = await open();
    expect(rowsOf(await caller.chat.getDataRows(ask))).toEqual([[1]]);
    await upsertSetting(harness.rawDb, "chat_enabled", false);
    await expect(caller.chat.getDataRows(ask)).rejects.toThrow(/available/);
    await expect(caller.chat.listDataTables()).rejects.toThrow(/available/);
    harness.cleanup();

    harness = await createTestCaller(viewerSession);
    await expect(harness.caller.chat.getDataRows(ask)).rejects.toThrow(
      /available/,
    );
  });

  it("nobody on a demo server or with a demo profile open, or signed out", async () => {
    await open();
    const as = (ctx: object) =>
      createCallerFactory(chatRouter)({
        db: harness.rawDb,
        session: adminSession,
        source: { kind: "household" },
        ...ctx,
      });
    await expect(
      as({ source: { kind: "none" } }).getDataRows(ask),
    ).rejects.toThrow();
    await expect(
      as({ source: { kind: "demo", profile: "single-income" } }).getDataRows(
        ask,
      ),
    ).rejects.toThrow();
    await expect(as({ session: null }).getDataRows(ask)).rejects.toThrow(
      /Not authenticated/,
    );
  });
});

describe("what a query can read", () => {
  /** A person with every permission a table asks for. */
  const everything = createViewerSessionWithPermissions(["portfolio"]);

  it("never a key, a sign-in, a setting, a log or a cache", async () => {
    const caller = await open(everything);
    const { tables } = await caller.chat.listDataTables();
    const listed = tables.map((t) => t.name);
    expect(listed).toContain("transactions");
    for (const hidden of [
      "api_connections",
      "app_settings",
      "local_admins",
      "change_log",
      "state_versions",
      "state_version_tables",
      "budget_api_cache",
      "projection_cache",
      "sync_request_log",
    ]) {
      expect(listed).not.toContain(hidden);
      expect(
        await caller.chat.getDataRows({ sql: `select * from ${hidden}` }),
      ).toEqual({ error: expect.stringMatching(/no such table/) });
    }
  });

  it("every table listed, with the columns it names, and no note, memo or key in any", async () => {
    const caller = await open(everything);
    const { sqlite } = harness;
    const NOTE = "a note only the household reads";
    const stored = sqlite
      .prepare("select name from sqlite_master where type = 'table'")
      .all() as { name: string }[];
    let marked = 0;
    for (const { name } of stored) {
      const columns = sqlite.pragma(`table_info("${name}")`) as {
        name: string;
      }[];
      for (const column of columns.filter((c) => /^notes?$/.test(c.name)))
        marked += sqlite
          .prepare(`update "${name}" set "${column.name}" = ?`)
          .run(NOTE).changes;
    }
    expect(marked).toBeGreaterThan(0);

    const { tables } = await caller.chat.listDataTables();
    for (const { name, columns } of tables) {
      const listed = columns.map((c) => c.replace("?", ""));
      expect(
        listed.filter((c) => /note|memo|token|secret|password|api_key/.test(c)),
        name,
      ).toEqual([]);
      const result = await caller.chat.getDataRows({
        sql: `select ${listed.join(", ")} from ${name}`,
      });
      expect(result, name).toHaveProperty("rows");
      const sent = JSON.stringify(result);
      for (const hidden of [NOTE, MEMO, KEY])
        expect(sent).not.toContain(hidden);
    }
  }, 60_000);

  it("the day a year's money is recorded through and a picked paycheck year are read, and no Medicare month is", async () => {
    const { tables } = await (await open()).chat.listDataTables();
    const columnsOf = (name: string) =>
      tables.find((t) => t.name === name)?.columns;
    expect(columnsOf("account_performance")).toContain("figures_through?");
    expect(columnsOf("jobs")).toContain("first_check_early_year?");
    expect(columnsOf("people")).toEqual([
      "id",
      "name",
      "birth_year",
      "is_primary",
    ]);
  });

  it("a plan's growth choice and what a budget line counts as are read, and no replaced growth setting is", async () => {
    const { chat } = await open();
    const { tables } = await chat.listDataTables();
    const columnsOf = (name: string) =>
      tables.find((t) => t.name === name)?.columns;
    const plan = columnsOf("retirement_profiles");
    expect(plan).toContain("growth_choice?");
    expect(plan).not.toContain("growth");
    expect(plan).not.toContain("glide_path");
    expect(columnsOf("budget_lines")).toContain("counts_as?");

    const { sqlite } = harness;
    const line = sqlite
      .prepare("select id, subcategory from budget_items limit 1")
      .get() as { id: number; subcategory: string };
    sqlite
      .prepare("update budget_items set counts_as = 'food' where id = ?")
      .run(line.id);
    expect(
      await chat.getDataRows({
        sql: `select distinct line from budget_lines where counts_as = 'food' and line = '${line.subcategory}'`,
      }),
    ).toMatchObject({ rows: [[line.subcategory]] });
  });

  it("holdings only with the Portfolio permission", async () => {
    const caller = await open();
    const { tables } = await caller.chat.listDataTables();
    for (const holdings of [
      "securities",
      "holding_observations",
      "investment_transactions",
      "simplefin_accounts",
    ]) {
      expect(tables.map((t) => t.name)).not.toContain(holdings);
      // However it is written: named in capitals, quoted, or beside a table it may read.
      for (const sql of [
        `select * from ${holdings}`,
        `select * from "${holdings.toUpperCase()}"`,
        `select p.name from people p left join [${holdings}] h on 1 = 1`,
      ])
        expect(await caller.chat.getDataRows({ sql }), sql).toEqual({
          error: expect.stringMatching(/portfolio permission/),
        });
    }
  });

  it("no investment transaction the bank took back", async () => {
    const caller = await open(everything);
    const { simplefinAccounts, investmentTransactions } = schema;
    const { id } = harness.db
      .insert(simplefinAccounts)
      .values({
        externalAccountId: "sf-example",
        orgName: "Example Bank",
        accountName: "Example Brokerage",
        lastBalance: "100",
      })
      .returning({ id: simplefinAccounts.id })
      .get();
    const bought = {
      simplefinAccountId: id,
      posted: "2026-02-02",
      description: "Bought Example Fund",
    };
    harness.db
      .insert(investmentTransactions)
      .values([
        { ...bought, externalId: "kept", amount: "-100" },
        {
          ...bought,
          externalId: "taken-back",
          amount: "-900",
          voidedAt: TEST_NOW,
        },
      ])
      .run();
    const result = await caller.chat.getDataRows({
      sql: "select sum(amount) from investment_transactions",
    });
    expect(rowsOf(result)).toEqual([[-100]]);
  });

  it("stored money as numbers, and an account number in a name hidden", async () => {
    const caller = await open();
    harness.sqlite
      .prepare("update savings_goals set name = 'Fund 12345678' where id = 2")
      .run();
    expect(
      rowsOf(
        await caller.chat.getDataRows({
          sql: "select name, target_amount + 1 from savings_goals where id in (2, 3)",
        }),
      ),
    ).toEqual([
      ["Fund [number hidden]", 8001],
      ["Home Repairs", 15001],
    ]);
  });

  it("the plan a year at a time as the Retirement page counts it", async () => {
    const caller = await open();
    const [[year, balance]] = rowsOf(
      await caller.chat.getDataRows({
        sql: "select year, balance_end from plan_years where phase = 'retired' order by year limit 1",
      }),
    ) as [[number, number]];
    const page = await caller.projection.readings.getYear({ year });
    expect(balance).toBeCloseTo(page.views!.today.fixedReturnPlan, 0);
  });

  it("a retired year's spending as the plan sets it, however its tax is paid", async () => {
    const caller = await open();
    const spending = async () =>
      rowsOf(
        await caller.chat.getDataRows({
          sql: "select spending from plan_years where phase = 'retired' order by year limit 1",
        }),
      );
    const taxOnTop = await spending();
    // Tax out of the withdrawal: the engine's own `spending` is then short by the tax.
    const { changes } = harness.sqlite
      .prepare("update retirement_settings set gross_up_for_taxes = 0")
      .run();
    expect(changes).toBeGreaterThan(0);
    expect(await spending()).toEqual(taxOnTop);
  });
});

describe.each(["ynab", "actual"] as const)("spending from %s", (service) => {
  const spentBy = async (
    caller: Awaited<ReturnType<typeof open>>,
    where: string,
    olderFromYear?: number,
  ) => {
    const result = await caller.chat.getDataRows({
      sql: `select year, round(sum(spent), 2) from transactions where ${where} group by year order by year`,
      olderFromYear,
    });
    return { rows: rowsOf(result), coverage: result.coverage };
  };

  it("is counted as the Expenses page counts it: splits by part, refunds netted", async () => {
    const caller = await open(viewerSession, service);
    const { rows } = await spentBy(caller, "category = 'Groceries'");
    expect(rows).toEqual([
      [2025, 200],
      [2026, 190],
    ]);
    const page = await caller.projection.readings.getExpensesComparison({
      period: "ytd",
    });
    const shown = page.categories.find((c) => c.name === "Groceries");
    expect(shown?.spent).toBe(190);
    // Pay and the card payment move money and aren't spending.
    expect((await spentBy(caller, "spent is not null")).rows).toEqual([
      [2025, 635],
      [2026, 197.25],
    ]);
  });

  it("in a year with only a tracking account's entries is not known, never $0", async () => {
    const caller = await open(viewerSession, service);
    const { rows, coverage } = await spentBy(caller, "1 = 1", 2023);
    expect(rows).toEqual([
      [2023, null],
      [2024, null],
      [2025, 635],
      [2026, 197.25],
    ]);
    expect(coverage).toBe(
      "Spending is known from 2025-03-04 through 2026-03-07. Before and after those days it is not known, not $0, even where other entries exist. Entries from before 2023-01-01 haven't been read: older_from_year reads them.",
    );
    // The same answer without the older years, on the day's own line.
    expect((await caller.chat.listDataTables()).coverage).toContain(
      "Spending is known from 2025-03-04",
    );
  });

  it("adds up by month, each month named", async () => {
    const caller = await open(viewerSession, service);
    const result = await caller.chat.getDataRows({
      sql: "select month, sum(spent) from transactions where spent is not null and year = 2026 group by month order by month",
    });
    expect(rowsOf(result)).toEqual([
      ["2026-01", 210],
      ["2026-02", -20],
      ["2026-03", 7.25],
    ]);
  });

  it("keeps a closed account's, a hidden category's and a renamed one's, under today's names", async () => {
    const caller = await open(viewerSession, service);
    const result = await caller.chat.getDataRows({
      sql: `select payee, category, account, amount, spent from transactions
        where account = 'Old Bank' or payee in ('Pine Lake Camp', 'The Copper Fork') order by date`,
    });
    expect(rowsOf(result)).toEqual([
      ["Pine Lake Camp", "Summer Camp", "Visa", -300, 300],
      ["Hardware Barn", "Household Supplies", "Old Bank", -25, 25],
      ["The Copper Fork", "Restaurants", "Visa", -60, 60],
    ]);
  });

  it("leaves both sides of a transfer, pay and a tracking account's entries out of spending", async () => {
    const caller = await open(viewerSession, service);
    const result = await caller.chat.getDataRows({
      sql: "select account, amount, is_spending from transactions where spent is null order by date, amount",
      olderFromYear: 2023,
    });
    expect(rowsOf(result)).toEqual([
      ["Old Car (tracking)", 21000, 0],
      ["Old Car (tracking)", -3000, 0],
      ["Checking", 3540, 0],
      ["Checking", -2500, 0],
      ["Visa", 2500, 0],
    ]);
  });

  const OLDER = [entry("2022-05-05", "Hill Grocer", [["Groceries", -75]])];

  it("reads an older year when asked, and only then", async () => {
    const caller = await open(viewerSession, service, OLDER);
    const groceries = "category = 'Groceries'";
    const synced = await spentBy(caller, groceries);
    expect(synced.rows).toEqual([
      [2025, 200],
      [2026, 190],
    ]);
    expect(synced.coverage).toContain(
      "Entries from before 2025-01-01 haven't been read",
    );
    const older = await spentBy(caller, groceries, 2022);
    expect(older.rows).toEqual([
      [2022, 75],
      [2025, 200],
      [2026, 190],
    ]);
    expect(older.coverage).toContain("Spending is known from 2022-05-05");
  });

  it.each(["refused", "slow"] as const)(
    "says an older year couldn't be read when the app's answer is %s, and keeps the synced ones",
    async (how) => {
      const caller = await open(viewerSession, service, OLDER);
      breakBudgetApp(how);
      const { rows, coverage } = await spentBy(
        caller,
        "category = 'Groceries'",
        2022,
      );
      expect(rows).toEqual([
        [2025, 200],
        [2026, 190],
      ]);
      expect(coverage).toMatch(
        /^Spending is known from 2025-03-04 .* Earlier years couldn't be read from the app\.$/,
      );
    },
    30_000,
  );

  describe("when the app is slow", () => {
    const SQL = "select sum(spent) from transactions where year = 2022";
    /** A whole fetch at a second a call, and no more: the query's own 5-second limit runs on the
     *  same clock. Actual sends its three lists at once, then one call for each of 5 accounts. */
    const FETCH_MS = service === "actual" ? 6_000 : 1_000;
    /** One person's question: every query in it shares the request's reads. */
    const question = () =>
      createCallerFactory(chatRouter)({
        db: harness.rawDb,
        session: viewerSession,
        source: { kind: "household" },
        reads: createReadMemo(),
      });
    const openSlow = async (delayMs: number) => {
      await open(viewerSession, service, OLDER);
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
      return slowBudgetApp(delayMs);
    };
    /** Lets everything but the timers run until the app has been asked. */
    const asked = async (calls: string[]) => {
      while (calls.length === 0)
        await new Promise((resolve) => setImmediate(resolve));
    };
    afterEach(() => {
      vi.useRealTimers();
    });

    it("a query that needs no older years doesn't wait, and two people share one fetch", async () => {
      const calls = await openSlow(1_000);
      const older = [question(), question()].map((q) =>
        q.getDataRows({ sql: SQL, olderFromYear: 2022 }),
      );
      await asked(calls);
      // No time passes here: this would never settle if it waited for the app.
      expect(rowsOf(await question().getDataRows({ sql: SQL }))).toEqual([
        [null],
      ]);
      await vi.advanceTimersByTimeAsync(FETCH_MS);
      for (const result of await Promise.all(older))
        expect(rowsOf(result)).toEqual([[75]]);
      expect(new Set(calls).size).toBe(calls.length);
    });

    it("waits 60 seconds a question in all, then answers for the synced years", async () => {
      // Actual answers each call within its 15 seconds, but needs one per account. YNAB sends
      // one call, given up three times in 48 seconds, so its second year runs out of time.
      const calls = await openSlow(service === "actual" ? 14_000 : 100_000);
      const q = question();
      if (service === "ynab") {
        const first = q.getDataRows({ sql: SQL, olderFromYear: 2023 });
        await asked(calls);
        await vi.advanceTimersByTimeAsync(48_000);
        expect((await first).coverage).toMatch(/couldn't be read/);
      }
      const before = calls.length;
      const all = q.getDataRows({
        sql: "select year, round(sum(spent), 2) from transactions where spent is not null group by year order by year",
        olderFromYear: 2022,
      });
      while (calls.length === before)
        await new Promise((resolve) => setImmediate(resolve));
      await vi.advanceTimersByTimeAsync(service === "actual" ? 60_000 : 12_000);
      const result = await all;
      expect(rowsOf(result)).toEqual([
        [2025, 635],
        [2026, 197.25],
      ]);
      expect(result.coverage).toMatch(
        /^Spending is known from 2025-03-04 .* didn't send earlier years in time/,
      );
      // Asked again, the question doesn't wait or ask the app.
      const stopped = calls.length;
      const again = await q.getDataRows({ sql: SQL, olderFromYear: 2021 });
      expect(again.coverage).toBe(result.coverage);
      expect(rowsOf(again)).toEqual([[null]]);
      // The fetch ends too: Actual isn't asked for its last account.
      await vi.advanceTimersByTimeAsync(120_000);
      if (service === "actual") {
        expect(calls).toHaveLength(stopped);
        expect(calls.filter((c) => c.includes("/transactions"))).toHaveLength(
          4,
        );
      }
    });

    it("turns away a query past ten that are reading older years", async () => {
      const calls = await openSlow(1_000);
      const ten = Array.from({ length: 10 }, () =>
        question().getDataRows({ sql: SQL, olderFromYear: 2022 }),
      );
      await asked(calls);
      expect(
        await question().getDataRows({ sql: SQL, olderFromYear: 2022 }),
      ).toEqual({ error: expect.stringMatching(/Too many/) });
      await vi.advanceTimersByTimeAsync(FETCH_MS);
      for (const result of await Promise.all(ten))
        expect(rowsOf(result)).toEqual([[75]]);
    });
  });

  it("answers over five years and 12,000 more transactions", async () => {
    const many = Array.from({ length: 12_000 }, (_, i) =>
      entry(
        `${2021 + (i % 5)}-${String(1 + (i % 12)).padStart(2, "0")}-15`,
        `Store ${i % 300}`,
        [["Coffee", -(1 + (i % 90))]],
      ),
    );
    const byYear = new Map<number, number>();
    for (const { date, lines } of many) {
      const year = Number(date.slice(0, 4));
      byYear.set(year, (byYear.get(year) ?? 0) - lines[0][1]);
    }
    const caller = await open(viewerSession, service, many);
    const { rows } = await spentBy(caller, "payee like 'Store %'", 2021);
    expect(rows).toEqual([...byYear].sort(([a], [b]) => a - b));
    const all = await caller.chat.getDataRows({
      sql: "select * from transactions",
      olderFromYear: 2021,
    });
    expect(all).toMatchObject({ more: true });
    expect(rowsOf(all)).not.toHaveLength(0);
  }, 60_000);
});

it("spending with no budget app is not known, never $0", async () => {
  const caller = await open(viewerSession, null);
  expect(
    await caller.chat.getDataRows({
      sql: "select sum(spent) from transactions",
    }),
  ).toMatchObject({
    rows: [[null]],
    coverage: expect.stringMatching(/not known, not \$0/),
  });
});

it("tries several plan changes at once and saves none", async () => {
  const caller = await open(viewerSession, null);
  const none = { retireYears: 0, retirementSpending: 0, extraSaving: 0 };
  const same = await caller.projection.computePlanChange(none);
  if (!("savedPlan" in same)) throw new Error(JSON.stringify(same));
  expect(same.changedPlan).toEqual(same.savedPlan);
  const more = await caller.projection.computePlanChange({
    ...none,
    extraSaving: 500,
  });
  if (!("savedPlan" in more)) throw new Error(JSON.stringify(more));
  expect(more.savedPlan).toEqual(same.savedPlan);
  expect(more.changedPlan?.nestEggAtRetirement).toBeGreaterThan(
    more.savedPlan?.nestEggAtRetirement ?? 0,
  );
  const later = await caller.projection.computePlanChange({
    ...none,
    retireYears: 2,
  });
  if (!("savedPlan" in later)) throw new Error(JSON.stringify(later));
  expect(later.changedPlan?.retirementYear).toBe(
    (later.savedPlan?.retirementYear ?? 0) + 2,
  );
});
