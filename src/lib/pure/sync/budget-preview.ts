import type { ApiSyncDirection } from "@/lib/config/enum-values";
import type { BudgetInput } from "@/lib/pure/budget/budget.types";
import { budgetPushAmount } from "@/lib/pure/budget/item-amount";
import type { PushAmountSource } from "@/lib/pure/budget/item-amount";
import {
  accountsCountedAs,
  isCashAccount,
} from "@/lib/pure/sync/account-mapping";

export function previewCash(
  conn: {
    accountMappings: Parameters<typeof accountsCountedAs>[0] | null;
  },
  accounts: {
    id: string;
    name: string;
    type: string;
    onBudget: boolean;
    closed: boolean;
    balance: number;
  }[],
) {
  const mapped = accountsCountedAs(conn.accountMappings ?? [], "cash");
  const onBudgetCashAccounts = accounts.filter((a) =>
    mapped.length > 0 ? mapped.includes(a.id) : !a.closed && isCashAccount(a),
  );
  const apiCash = onBudgetCashAccounts.reduce((sum, a) => sum + a.balance, 0);
  return { onBudgetCashAccounts, apiCash };
}

/** How a Ledgr item or fund stands against the budget app's categories. */
export type MatchStatus =
  "linked" | "suggested" | "unmatched" | "orphaned" | "hidden";

/**
 * A stored link to a category that isn't among the visible ones. Hidden in the budget app: the
 * category is still there, under its current name. Otherwise "orphaned": the id resolves to
 * nothing (the budget was rebuilt upstream, which regenerates ids), so the UI offers a re-link
 * rather than a push that would write nowhere. Never "linked".
 */
function unresolvedLink(
  hiddenNames: ReadonlyMap<string, string>,
  categoryId: string,
  storedName: string | null,
) {
  const hiddenName = hiddenNames.get(categoryId);
  return {
    status: hiddenName === undefined ? "orphaned" : "hidden",
    apiCategoryId: categoryId,
    apiCategoryName: hiddenName ?? storedName,
  } as const;
}

export function previewApiCategories(
  monthCache: {
    data: {
      categories: {
        id: string;
        budgeted: number;
        activity: number;
        balance: number;
      }[];
    };
  } | null,
  categoryGroups: {
    name: string;
    hidden: boolean;
    categories: { id: string; name: string; hidden: boolean }[];
  }[],
) {
  // A cached month from any version is cast, not parsed; it may hold none.
  const monthCategories = monthCache?.data?.categories ?? [];
  const monthMap = new Map(monthCategories.map((c) => [c.id, c]));

  const apiCats: Array<{
    id: string;
    name: string;
    groupName: string;
    budgeted: number;
    activity: number;
    balance: number;
  }> = [];
  // Never offered or matched; kept so a link to one reads "hidden".
  const hiddenNames = new Map<string, string>();
  for (const g of categoryGroups) {
    for (const c of g.categories) {
      if (g.hidden || c.hidden) {
        hiddenNames.set(c.id, c.name);
        continue;
      }
      const m = monthMap.get(c.id);
      apiCats.push({
        id: c.id,
        name: c.name,
        groupName: g.name,
        budgeted: m?.budgeted ?? 0,
        activity: m?.activity ?? 0,
        balance: m?.balance ?? 0,
      });
    }
  }

  // Normalize name for fuzzy matching: strip non-alpha chars (emoji, parens, symbols), lowercase, trim
  const normalize = (s: string) =>
    s
      .replace(/\(.*?\)/g, "")
      .replace(/[^a-zA-Z0-9 ]/g, "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  return { apiCats, hiddenNames, normalize };
}

export function matchBudgetItems(
  budgetItemRows: (PushAmountSource & {
    id: number;
    category: BudgetInput["items"][number]["category"];
    subcategory: string;
    apiCategoryId: string | null;
    apiCategoryName: string | null;
    apiSyncDirection: ApiSyncDirection | null;
    contributionAccountId: number | null;
  })[],
  { apiCats, hiddenNames, normalize }: ReturnType<typeof previewApiCategories>,
  /** The linked column `index` of the profile's `of` columns (past them: $0). */
  column: { index: number; of: number },
) {
  type BudgetMatch = {
    budgetItemId: number;
    ledgrName: string;
    ledgrCategory: string;
    ledgrAmount: number | null; // null: the push skips it (budgetPushAmount)
    status: MatchStatus;
    apiCategoryId: string | null;
    apiCategoryName: string | null;
    apiGroupName: string | null;
    apiBudgeted: number | null;
    apiActivity: number | null;
    syncDirection: "pull" | "push" | "both" | null;
    nameDrifted?: boolean;
    categoryDrifted?: boolean;
    contributionAccountId: number | null;
  };

  const usedApiIds = new Set<string>();
  const budgetMatches: BudgetMatch[] = [];
  const ledgr = (item: (typeof budgetItemRows)[number]) => ({
    budgetItemId: item.id,
    ledgrName: item.subcategory,
    ledgrCategory: item.category,
    ledgrAmount: budgetPushAmount(item, column.index, column.of).amount,
  });

  // First pass: already linked items
  for (const item of budgetItemRows) {
    if (item.apiCategoryId) {
      const apiCat = apiCats.find((c) => c.id === item.apiCategoryId);
      usedApiIds.add(item.apiCategoryId);
      if (!apiCat) {
        budgetMatches.push({
          ...ledgr(item),
          ...unresolvedLink(
            hiddenNames,
            item.apiCategoryId,
            item.apiCategoryName,
          ),
          apiGroupName: null,
          apiBudgeted: null,
          apiActivity: null,
          syncDirection: item.apiSyncDirection,
          contributionAccountId: item.contributionAccountId,
        });
        continue;
      }
      budgetMatches.push({
        ...ledgr(item),
        status: "linked",
        apiCategoryId: item.apiCategoryId,
        apiCategoryName: apiCat.name,
        apiGroupName: apiCat.groupName,
        apiBudgeted: apiCat.budgeted,
        apiActivity: apiCat.activity,
        syncDirection: item.apiSyncDirection,
        nameDrifted: item.subcategory !== apiCat.name,
        categoryDrifted: item.category !== apiCat.groupName,
        contributionAccountId: item.contributionAccountId,
      });
    }
  }

  // Second pass: fuzzy match unlinked items
  for (const item of budgetItemRows) {
    if (item.apiCategoryId) continue;
    const normSub = normalize(item.subcategory);
    const match = apiCats.find(
      (c) => !usedApiIds.has(c.id) && normalize(c.name) === normSub,
    );
    if (match) {
      usedApiIds.add(match.id);
      budgetMatches.push({
        ...ledgr(item),
        status: "suggested",
        apiCategoryId: match.id,
        apiCategoryName: match.name,
        apiGroupName: match.groupName,
        apiBudgeted: match.budgeted,
        apiActivity: match.activity,
        syncDirection: null,
        contributionAccountId: item.contributionAccountId,
      });
    } else {
      budgetMatches.push({
        ...ledgr(item),
        status: "unmatched",
        apiCategoryId: null,
        apiCategoryName: null,
        apiGroupName: null,
        apiBudgeted: null,
        apiActivity: null,
        syncDirection: null,
        contributionAccountId: item.contributionAccountId,
      });
    }
  }
  return { usedApiIds, budgetMatches };
}

export function matchSavingsGoals(
  savingsGoalRowsWithLinks: {
    id: number;
    name: string;
    isEmergencyFund: boolean;
    apiCategoryId: string | null;
    apiCategoryName: string | null;
    reimbursementApiCategoryId: string | null;
  }[],
  { apiCats, hiddenNames, normalize }: ReturnType<typeof previewApiCategories>,
  usedApiIds: Set<string>,
  conn: { skippedCategoryIds: string[] | null },
) {
  type SavingsMatch = {
    goalId: number;
    goalName: string;
    status: MatchStatus;
    apiCategoryId: string | null;
    apiCategoryName: string | null;
    apiBalance: number | null;
    nameDrifted?: boolean;
    isEmergencyFund: boolean;
    reimbursementApiCategoryId: string | null;
  };

  const usedSavingsApiIds = new Set<string>();
  const savingsMatches: SavingsMatch[] = [];

  for (const goal of savingsGoalRowsWithLinks) {
    if (goal.apiCategoryId) {
      const apiCat = apiCats.find((c) => c.id === goal.apiCategoryId);
      usedSavingsApiIds.add(goal.apiCategoryId);
      if (!apiCat) {
        savingsMatches.push({
          goalId: goal.id,
          goalName: goal.name,
          ...unresolvedLink(
            hiddenNames,
            goal.apiCategoryId,
            goal.apiCategoryName,
          ),
          apiBalance: null,
          isEmergencyFund: goal.isEmergencyFund,
          reimbursementApiCategoryId: goal.reimbursementApiCategoryId ?? null,
        });
        continue;
      }
      savingsMatches.push({
        goalId: goal.id,
        goalName: goal.name,
        status: "linked",
        apiCategoryId: goal.apiCategoryId,
        apiCategoryName: apiCat.name,
        apiBalance: apiCat.balance,
        nameDrifted: goal.name !== apiCat.name,
        isEmergencyFund: goal.isEmergencyFund,
        reimbursementApiCategoryId: goal.reimbursementApiCategoryId ?? null,
      });
    }
  }

  // Fuzzy match unlinked savings goals
  for (const goal of savingsGoalRowsWithLinks) {
    if (goal.apiCategoryId) continue;
    const normGoal = normalize(goal.name);
    const match = apiCats.find(
      (c) =>
        !usedApiIds.has(c.id) &&
        !usedSavingsApiIds.has(c.id) &&
        normalize(c.name) === normGoal,
    );
    if (match) {
      usedSavingsApiIds.add(match.id);
      savingsMatches.push({
        goalId: goal.id,
        goalName: goal.name,
        status: "suggested",
        apiCategoryId: match.id,
        apiCategoryName: match.name,
        apiBalance: match.balance,
        isEmergencyFund: goal.isEmergencyFund,
        reimbursementApiCategoryId: goal.reimbursementApiCategoryId ?? null,
      });
    } else {
      savingsMatches.push({
        goalId: goal.id,
        goalName: goal.name,
        status: "unmatched",
        apiCategoryId: null,
        apiCategoryName: null,
        apiBalance: null,
        isEmergencyFund: goal.isEmergencyFund,
        reimbursementApiCategoryId: goal.reimbursementApiCategoryId ?? null,
      });
    }
  }

  // API categories with no Ledgr match (budget or savings)
  const skippedIds = new Set(conn.skippedCategoryIds ?? []);
  const allUnmatchedApi = apiCats
    .filter((c) => !usedApiIds.has(c.id) && !usedSavingsApiIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      groupName: c.groupName,
      budgeted: c.budgeted,
    }));
  const unmatchedApi = allUnmatchedApi.filter((c) => !skippedIds.has(c.id));
  const skippedApi = allUnmatchedApi.filter((c) => skippedIds.has(c.id));
  return { savingsMatches, unmatchedApi, skippedApi };
}

export function previewAssetAccounts(
  assetItems: { id: number; name: string; year: number; value: string }[],
  currentYear: number,
) {
  const assetByName = new Map<
    string,
    { id: number; value: number; year: number }
  >();
  for (const a of assetItems) {
    if (a.year > currentYear) continue;
    const existing = assetByName.get(a.name);
    if (!existing || a.year > existing.year) {
      assetByName.set(a.name, {
        id: a.id,
        value: Number(a.value),
        year: a.year,
      });
    }
  }
  const assetLocalAccounts = Array.from(assetByName.entries())
    .map(([name, { id, value }]) => ({ label: name, balance: value, id }))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  return { assetLocalAccounts };
}
