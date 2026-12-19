// The budget apps Ledgr connects to, with no Zod so client components can
// read the list and labels; budgetApiServiceSchema is in enum-values.schema.ts.

/** Every per-service list derives from these keys;
 *  `lib/budget-api/providers.ts` adds each one's client. */
export const BUDGET_API_SERVICE_VALUES = ["ynab", "actual"] as const;
export type BudgetApiService = (typeof BUDGET_API_SERVICE_VALUES)[number];
/** The calendar years of transactions a sync fetches, this year included. */
export const SYNCED_TRANSACTION_YEARS = 2;

/** Each service's display name. */
export const BUDGET_SERVICES = {
  ynab: { label: "YNAB" },
  actual: { label: "Actual Budget" },
} as const satisfies Record<BudgetApiService, { label: string }>;

/** The targets a push writes: a balance to hold, or an amount each month. */
export const GOAL_SHAPES = ["target-balance", "monthly"] as const;
export type GoalShape = (typeof GOAL_SHAPES)[number];

/** True for a known service key (a stored setting can hold anything). */
export function isBudgetApiService(value: unknown): value is BudgetApiService {
  return typeof value === "string" && Object.hasOwn(BUDGET_SERVICES, value);
}
