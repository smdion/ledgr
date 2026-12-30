// Budget API client interface — implemented by YNAB and Actual Budget clients.
// All amounts in the interface use dollars (number).

import type { GoalShape } from "@/lib/config/budget-apps";
import type { MonthBudget } from "@/lib/pure/budget/month-budget";
import type {
  BudgetAccount,
  BudgetCategoryGroup,
  BudgetMonthDetail,
  BudgetTransaction,
  NewBudgetTransaction,
} from "./types";

/** A goal write whose reads and checks are done; `apply` only writes. */
export interface PreparedGoalWrite {
  apply(): Promise<void>;
}

export interface BudgetAPIClient {
  /** Resolves when the budget answers; throws the service's error, so the
   *  user can be told why it didn't. */
  testConnection(): Promise<void>;

  /** Human-readable name of the connected budget */
  getBudgetName(): Promise<string>;

  // -- Accounts --

  /** List all accounts in the budget */
  getAccounts(): Promise<BudgetAccount[]>;

  /** An account's balance: transactions dated on or before `asOfDate`
   *  ("YYYY-MM-DD"), or up to today when omitted. A snapshot push passes its
   *  own date so later-dated transactions don't change its adjustment. */
  getAccountBalance(accountId: string, asOfDate?: string): Promise<number>;

  // -- Categories & Months --

  /** Category groups with nested categories; numbers are `asOf`'s month's. */
  getCategories(asOf: Date): Promise<BudgetCategoryGroup[]>;

  /** Detailed month with per-category data. Callers always pass `month` as
   *  `YYYY-MM-01`; each client converts to its own wire format (Actual's
   *  wrapper wants `YYYY-MM`, see ActualClient's `toActualMonthId`). */
  getMonthDetail(month: string): Promise<BudgetMonthDetail>;

  /** What each category was budgeted in `months` ("YYYY-MM"), read without goals. A month the
   *  budget doesn't hold is left out, never sent as $0. */
  getMonthBudgets(months: readonly string[]): Promise<MonthBudget[]>;

  /** Reads and checks a goal write: `"orphaned-link"` if the category is gone,
   *  `"conflict"` if its target has another shape. `apply()` only writes, so a
   *  push reads every item first. Each client says how it stores the shapes. */
  prepareGoalWrite(
    categoryId: string,
    shape: GoalShape,
    targetAmount: number,
  ): Promise<PreparedGoalWrite>;

  // -- Transactions --

  /** List transactions since a date. `signal` stops a list that takes several
   *  requests before its next one. */
  getTransactions(
    sinceDate: string,
    signal?: AbortSignal,
  ): Promise<BudgetTransaction[]>;

  /** Create a new transaction, returns the transaction ID */
  createTransaction(tx: NewBudgetTransaction): Promise<string>;

  /** The transaction `createTransaction(tx)` would have written, found by
   *  its deterministic import id on `tx.date`, or null. For a write whose
   *  response was lost or unreadable: it may have been applied. */
  findCreatedTransaction(tx: NewBudgetTransaction): Promise<string | null>;

  /** Delete a transaction by ID */
  deleteTransaction(transactionId: string): Promise<void>;

  /** List transactions for a single account since a date */
  getAccountTransactions(
    accountId: string,
    sinceDate: string,
  ): Promise<BudgetTransaction[]>;
}
