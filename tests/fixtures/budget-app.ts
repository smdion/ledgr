/**
 * A made-up budget app, YNAB or Actual, connected and synced: spending from March 2025 to the
 * test clock's day, and an old tracking account whose entries go back to 2023. Few enough
 * transactions to add up by hand. The app's own client reads it, from answers in the shape each
 * app sends (YNAB API spec 1.88.0, actual-http-api), so no network call runs.
 */
import { vi } from "vitest";
import { resetActualWrapperGates } from "@/lib/budget-api/actual-client";
import { cacheSet } from "@/lib/budget-api/cache";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import type { BudgetAPIClient } from "@/lib/budget-api/interface";
import type { BudgetApiService } from "@/lib/config/budget-apps";
import { YNAB_INCOME_GROUP } from "@/lib/config/ynab";
import { encryptJson } from "@/lib/crypto";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { ynabCategory, ynabTransaction } from "./ynab-spec";

/** A memo no query may see. */
export const MEMO = "a memo only the household reads";

const GROUPS = {
  Income: ["Pay"],
  Food: ["Groceries", "Restaurants", "Coffee"],
  Home: ["Household Supplies", "Summer Camp"],
};
/** Hidden once the camp was over: Actual marks it, and YNAB moves it to a group of its own. */
const HIDDEN = "Summer Camp";
const CATEGORIES = Object.entries(GROUPS).flatMap(([group, names]) =>
  names.map((name) => ({ name, group, hidden: name === HIDDEN })),
);

const ACCOUNTS = [
  { id: "Visa", offbudget: false, closed: false },
  { id: "Checking", offbudget: false, closed: false },
  { id: "Old Bank", offbudget: false, closed: true },
  { id: "Old Car (tracking)", offbudget: true, closed: false },
  // No entries: only one more list to ask Actual for.
  { id: "Empty Savings", offbudget: false, closed: false },
];

type Line = [category: string | null, amount: number];
export type Entry = {
  date: string;
  payee: string;
  lines: [Line, ...Line[]];
  account: string;
  /** The account the money moved to: no spending. */
  transferTo?: string;
  /** The category's name when it was entered, renamed since. */
  oldName?: string;
  /** Deleted in the app: YNAB still lists it, marked. */
  deleted?: boolean;
};

export const entry = (
  date: string,
  payee: string,
  lines: Entry["lines"],
  more: Partial<Entry> = {},
): Entry => ({ date, payee, lines, account: "Visa", ...more });

const TRACKED = { account: "Old Car (tracking)" };

/** 2025: groceries 200, the Corner Market 120, all spending 635 (120 + 130 + 60 + 25 + 300).
 *  2026: groceries 190, nothing at the Corner Market, all spending 197.25. */
const ENTRIES: Entry[] = [
  // The tracking account's value, typed by hand: no category, so none of it is spending.
  entry("2023-02-01", "Starting Balance", [[null, 21_000]], TRACKED),
  entry("2024-02-01", "Corner Market", [[null, -3_000]], TRACKED),
  entry("2025-03-04", "Corner Market", [["Groceries", -120]]),
  entry("2025-06-14", "Big Store", [
    ["Groceries", -80],
    ["Household Supplies", -50],
  ]),
  entry("2025-07-10", "Pine Lake Camp", [[HIDDEN, -300]]),
  entry("2025-08-02", "Hardware Barn", [["Household Supplies", -25]], {
    account: "Old Bank",
  }),
  entry("2025-11-08", "The Copper Fork", [["Restaurants", -60]], {
    oldName: "Eating Out",
  }),
  entry("2025-12-01", "Hill Grocer", [["Groceries", -999]], { deleted: true }),
  entry("2026-01-10", "Hill Grocer", [["Groceries", -210]]),
  entry("2026-02-20", "Hill Grocer", [["Groceries", 20]]),
  entry("2026-02-27", "BigCo Payroll", [["Pay", 3_540]], {
    account: "Checking",
  }),
  entry("2026-02-28", "", [[null, -2_500]], {
    account: "Checking",
    transferTo: "Visa",
  }),
  entry("2026-02-28", "", [[null, 2_500]], { transferTo: "Checking" }),
  entry("2026-03-03", "Star Coffee", [["Coffee", -7.25]]),
];

const idOf = (kind: string, name: string) => `${kind}-${name}`;
const totalOf = (lines: Entry["lines"]) =>
  lines.reduce((sum, [, amount]) => sum + amount, 0);
/** A split's parts as the app lists them, one part since deleted; none for a plain one. */
const partsOf = <T>(
  { lines }: Entry,
  part: (line: Line, deleted: boolean) => T,
) =>
  lines.length > 1
    ? [...lines.map((line) => part(line, false)), part([lines[0][0], -1], true)]
    : [];

/** What YNAB answers for `path`, in milliunits. */
function ynabAnswer(path: string, entries: readonly Entry[]): unknown {
  const milli = (amount: number) => Math.round(amount * 1000);
  const category = (name: string | null) => ({
    category_id: name && idOf("cat", name),
    category_name: name,
  });
  if (path === "/categories") {
    const groups = [...Object.keys(GROUPS), "Hidden Categories"];
    const groupOf = (c: (typeof CATEGORIES)[number]) =>
      c.hidden ? "Hidden Categories" : c.group;
    return {
      data: {
        category_groups: groups.map((group) => ({
          id: idOf("group", group),
          name: group === "Income" ? YNAB_INCOME_GROUP : group,
          hidden: false,
          deleted: false,
          categories: CATEGORIES.filter((c) => groupOf(c) === group).map((c) =>
            ynabCategory({
              id: idOf("cat", c.name),
              name: c.name,
              hidden: c.hidden,
              category_group_id: idOf("group", group),
            }),
          ),
        })),
      },
    };
  }
  const since = /^\/transactions\?since_date=(.*)$/.exec(path)?.[1];
  if (!since) return undefined;
  return {
    data: {
      transactions: entries
        .filter((e) => e.date >= since)
        .map((e, i) =>
          ynabTransaction({
            id: `tx-${i}`,
            date: e.date,
            amount: milli(totalOf(e.lines)),
            memo: MEMO,
            account_id: idOf("account", e.account),
            account_name: e.account,
            payee_name: e.transferTo ? `Transfer : ${e.transferTo}` : e.payee,
            ...(e.lines.length > 1
              ? { category_id: "cat-split", category_name: "Split" }
              : category(e.lines[0][0])),
            ...(e.oldName && { category_name: e.oldName }),
            deleted: e.deleted ?? false,
            subtransactions: partsOf(e, ([name, amount], deleted) => ({
              ...category(name),
              amount: milli(amount),
              memo: MEMO,
              deleted,
            })),
          }),
        ),
    },
  };
}

/** What Actual answers for `path`: whole cents, and ids for every name. */
function actualAnswer(path: string, entries: readonly Entry[]): unknown {
  const cents = (amount: number) => Math.round(amount * 100);
  const groups = Object.keys(GROUPS).map((name) => ({
    id: idOf("group", name),
    name,
    is_income: name === "Income",
    hidden: false,
  }));
  const categories = CATEGORIES.map((c) => ({
    id: idOf("cat", c.name),
    name: c.name,
    group_id: idOf("group", c.group),
    is_income: c.group === "Income",
    hidden: c.hidden,
  }));
  const payeeOf = (e: Entry) =>
    e.transferTo ? idOf("transfer", e.transferTo) : idOf("payee", e.payee);
  if (path === "/accounts")
    return {
      data: ACCOUNTS.map((a) => ({
        ...a,
        id: idOf("account", a.id),
        name: a.id,
      })),
    };
  if (path === "/categorygroups") return { data: groups };
  if (path === "/categories") return { data: categories };
  if (path === "/payees") {
    const byId = new Map(
      entries.map((e) => [
        payeeOf(e),
        {
          id: payeeOf(e),
          name: e.payee,
          transfer_acct: e.transferTo ? idOf("account", e.transferTo) : null,
        },
      ]),
    );
    return { data: [...byId.values()] };
  }
  if (path.startsWith("/notes/")) return { data: "" };
  if (path.startsWith("/months/"))
    return {
      data: {
        month: path.slice("/months/".length),
        totalIncome: 0,
        totalBudgeted: 0,
        totalSpent: 0,
        toBudget: 0,
        categoryGroups: groups.map((group) => ({
          ...group,
          categories: categories
            .filter((c) => c.group_id === group.id)
            .map((c) =>
              c.is_income
                ? { ...c, received: 0 }
                : { ...c, budgeted: 0, spent: 0, balance: 0 },
            ),
        })),
      },
    };
  const listed = /^\/accounts\/([^/]+)\/transactions\?since_date=([^&]*)/.exec(
    path,
  );
  if (!listed) return undefined;
  const account = decodeURIComponent(listed[1]!);
  return {
    data: entries
      .filter(
        (e) =>
          !e.deleted &&
          idOf("account", e.account) === account &&
          e.date >= listed[2]!,
      )
      .map((e, i) => {
        const category = (name: string | null) => name && idOf("cat", name);
        return {
          id: `${account}-${i}`,
          account,
          date: e.date,
          amount: cents(totalOf(e.lines)),
          payee: payeeOf(e),
          // A split's parent can keep a category of its own.
          category: category(e.lines[0][0]),
          notes: MEMO,
          imported_id: null,
          cleared: true,
          reconciled: false,
          subtransactions: partsOf(e, ([name, amount], tombstone) => ({
            category: category(name),
            amount: cents(amount),
            notes: MEMO,
            tombstone,
          })),
        };
      }),
  };
}

const CONFIG = {
  ynab: { accessToken: "made-up", budgetId: "made-up" },
  actual: {
    serverUrl: "http://actual.test",
    apiKey: "made-up",
    budgetSyncId: "made-up",
  },
};

const APPS: Record<
  BudgetApiService,
  {
    url: string;
    answer: (path: string, entries: readonly Entry[]) => unknown;
    client: () => BudgetAPIClient;
  }
> = {
  ynab: {
    url: "https://api.ynab.com/v1/budgets/made-up",
    answer: ynabAnswer,
    client: () => BUDGET_PROVIDERS.ynab.createClient(CONFIG.ynab),
  },
  actual: {
    url: "http://actual.test/v1/budgets/made-up",
    answer: actualAnswer,
    client: () => BUDGET_PROVIDERS.actual.createClient(CONFIG.actual),
  },
};

/** From now on the app refuses the saved key, or is too slow and each call is given up. */
export function breakBudgetApp(how: "refused" | "slow") {
  vi.stubGlobal("fetch", async () => {
    if (how === "refused") return new Response("{}", { status: 401 });
    throw new DOMException("This operation was aborted", "AbortError");
  });
}

/** From now on the app takes `delayMs` to answer each call, and a call given up fails as a real
 *  one does. Returns the calls it gets, as they come. */
export function slowBudgetApp(delayMs: number) {
  const answer = globalThis.fetch;
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push(url);
    await new Promise<void>((resolve, reject) => {
      setTimeout(resolve, delayMs);
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("This operation was aborted", "AbortError")),
      );
    });
    return answer(url, init);
  });
  return calls;
}

/** Connects `service`, synced now, holding the entries above and `more`. The app answers any
 *  later read too, such as an older year's. The caller unstubs globals. */
export async function seedBudgetApp(
  db: Db,
  service: BudgetApiService,
  more: readonly Entry[] = [],
) {
  const app = APPS[service];
  const entries = [...ENTRIES, ...more];
  resetActualWrapperGates();
  vi.stubGlobal("fetch", async (url: string | URL) => {
    const answer = app.answer(String(url).replace(app.url, ""), entries);
    if (!answer) throw new Error(`the made-up app has no answer for ${url}`);
    return new Response(JSON.stringify(answer), { status: 200 });
  });
  await db
    .insert(schema.appSettings)
    .values({ key: "active_budget_api", value: service });
  await db.insert(schema.apiConnections).values({
    service,
    // The column holds the encrypted envelope under a generic type.
    config: encryptJson(CONFIG[service]) as never,
  });
  const client = app.client();
  await cacheSet(
    db,
    service,
    "categories",
    await client.getCategories(new Date()),
  );
  await cacheSet(
    db,
    service,
    "transactions",
    await client.getTransactions("2025-01-01"),
  );
}
