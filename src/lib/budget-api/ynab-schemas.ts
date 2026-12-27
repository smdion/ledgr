/** Every YNAB API response Ledgr reads, checked before use, as the
 *  `/budgets` paths send them (YNAB API spec 1.88.0's objects). Only the
 *  fields Ledgr reads are required; money is integer milliunits. */
import { z } from "zod/v4";

const milliunits = z.number().int();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const account = z.looseObject({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  on_budget: z.boolean(),
  closed: z.boolean(),
  balance: milliunits,
  cleared_balance: milliunits,
  transfer_payee_id: z.string().nullish(),
});

const category = z.looseObject({
  id: z.string(),
  name: z.string(),
  category_group_id: z.string(),
  /** Sent by a month's categories, not the category list. */
  category_group_name: z.string().optional(),
  hidden: z.boolean(),
  budgeted: milliunits,
  activity: milliunits,
  balance: milliunits,
  /** A category with no target has none of these. */
  goal_target: milliunits.nullish(),
  goal_type: z.string().nullish(),
  goal_cadence: z.number().int().nullish(),
  goal_cadence_frequency: z.number().int().nullish(),
  /** On a spending target: true asks for all of it each time, false refills up to it. */
  goal_needs_whole_amount: z.boolean().nullish(),
  note: z.string().nullish(),
  deleted: z.boolean(),
});

/** YNAB keeps a deleted category or group in its lists, marked: it reads
 *  as gone, as Actual's lists leave it out. */
const live = <T extends { deleted: boolean }>(items: T[]) =>
  items.filter((item) => !item.deleted);

const categories = z.array(category).transform(live);

const categoryGroup = z.looseObject({
  id: z.string(),
  name: z.string(),
  hidden: z.boolean(),
  deleted: z.boolean(),
  categories,
});

const monthSummary = z.looseObject({
  month: isoDate,
  income: milliunits,
  budgeted: milliunits,
  activity: milliunits,
  to_be_budgeted: milliunits,
});

const transaction = z.looseObject({
  id: z.string(),
  account_id: z.string(),
  account_name: z.string(),
  date: isoDate,
  amount: milliunits,
  payee_name: z.string().nullish(),
  category_id: z.string().nullish(),
  category_name: z.string().nullish(),
  memo: z.string().nullish(),
  /** "cleared", "uncleared" or "reconciled". */
  cleared: z.string(),
  approved: z.boolean(),
  deleted: z.boolean(),
  import_id: z.string().nullish(),
  subtransactions: z.array(
    z.looseObject({
      amount: milliunits,
      memo: z.string().nullish(),
      category_id: z.string().nullish(),
      category_name: z.string().nullish(),
      deleted: z.boolean(),
    }),
  ),
});

const data = <T extends z.ZodRawShape>(shape: T) =>
  z.looseObject({ data: z.looseObject(shape) });

export const ynabSchemas = {
  budgets: data({
    budgets: z.array(
      z.looseObject({
        id: z.string(),
        name: z.string(),
        last_modified_on: z.string().nullish(),
      }),
    ),
  }),
  accounts: data({ accounts: z.array(account) }),
  account: data({ account }),
  categories: data({
    category_groups: z.array(categoryGroup).transform(live),
  }),
  month: data({ month: monthSummary.extend({ categories }) }),
  /** The first day of each month the budget holds. */
  months: data({
    months: z
      .array(z.looseObject({ month: isoDate, deleted: z.boolean() }))
      .transform((months) => live(months).map((m) => m.month)),
  }),
  transactions: data({ transactions: z.array(transaction) }),
  /** A duplicate import_id comes back without `transaction`. */
  created: data({
    transaction: z.looseObject({ id: z.string() }).optional(),
  }),
  /** Ledgr reads nothing from these answers. */
  written: z.unknown(),
};

export type YnabAccount = z.infer<typeof account>;
export type YnabCategory = z.infer<typeof category>;
export type YnabCategoryGroup = z.infer<typeof categoryGroup>;
export type YnabMonth = z.infer<typeof monthSummary>;
export type YnabTransaction = z.infer<typeof transaction>;
