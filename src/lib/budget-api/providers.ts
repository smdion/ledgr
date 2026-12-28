// The budget providers: one entry per BudgetApiService, each with its
// client, built from a stored connection (labels: BUDGET_SERVICES).

import "server-only";
import type { BudgetApiService } from "@/lib/config/budget-apps";
import {
  YNAB_EXPENSE_EXCLUDED_CATEGORIES,
  YNAB_EXPENSE_EXCLUDED_GROUPS,
} from "@/lib/config/ynab";
import type { CredentialConfig } from "@/lib/db/shapes/credentials";
import type { BudgetAPIClient } from "./interface";
import { YnabClient } from "./ynab-client";
import { ActualClient } from "./actual-client";

interface BudgetProvider<S extends BudgetApiService> {
  /** The client for the service's saved credentials, as read. */
  createClient(config: CredentialConfig<S>): BudgetAPIClient;
  /** Category names the service keeps that are never household spending. */
  expenseExcludedCategories: ReadonlySet<string>;
  /** Category groups the service keeps that are never household spending. */
  expenseExcludedGroups: ReadonlySet<string>;
}

export const BUDGET_PROVIDERS: {
  [S in BudgetApiService]: BudgetProvider<S>;
} = {
  ynab: {
    expenseExcludedCategories: YNAB_EXPENSE_EXCLUDED_CATEGORIES,
    expenseExcludedGroups: YNAB_EXPENSE_EXCLUDED_GROUPS,
    createClient: (c) => new YnabClient(c.accessToken, c.budgetId),
  },
  actual: {
    expenseExcludedCategories: new Set(),
    expenseExcludedGroups: new Set(),
    createClient: (c) =>
      new ActualClient(c.serverUrl, c.apiKey, c.budgetSyncId),
  },
};
