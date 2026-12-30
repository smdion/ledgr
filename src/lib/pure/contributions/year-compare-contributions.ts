/** Two years' contributions side by side: whose money went in, and what each person left of an
 *  IRS limit. */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
  getDisplayConfig,
  getLimitGroup,
  type AccountCategory,
} from "@/lib/config/account-types";
import { accountTypeToPerformanceCategory } from "@/lib/config/display-labels";
import {
  ROOM_ISSUES,
  YEAR_COMPARE_CONTRIBUTION_ROWS as ROWS,
} from "@/lib/config/display-labels/year-compare-contributions";
import { HALF_CENT } from "@/lib/constants";
import { ageInYearOf } from "@/lib/pure/household/age";
import type { YearPair } from "@/lib/pure/investments/year-compare-investments";
import {
  compareMoney,
  type CompareRow,
} from "@/lib/pure/net-worth/year-compare";
import { formatList } from "@/lib/utils/format-list";
import { sumBy } from "@/lib/utils/math";
import { resolveIrsLimit } from "./irs-limits";

/** `totalContributions` includes the employer's. */
type Added = { totalContributions: number; employerContributions: number };
const ownMoney = (row: Added) =>
  row.totalContributions - row.employerContributions;

/** The employer's row shows when either year has any. */
export function contributionRows({
  earlier,
  later,
}: YearPair<Added>): CompareRow<"ownMoney" | "employerMoney">[] {
  const employer = compareMoney("employerMoney", ROWS.employerMoney, {
    earlier: earlier && earlier.employerContributions,
    later: later && later.employerContributions,
  });
  return [
    compareMoney("ownMoney", ROWS.ownMoney, {
      earlier: earlier && ownMoney(earlier),
      later: later && ownMoney(later),
    }),
    ...(employer.earlier || employer.later ? [employer] : []),
  ];
}

/** Account types that share one IRS limit, and their names. */
type LimitGroup = { types: AccountCategory[]; label: string };

/** Each IRS limit a past year can be held to. A limit that depends on coverage (an HSA's) is left
 *  out, because no year's coverage is stored. */
export function comparableLimits(): LimitGroup[] {
  const types = categoriesWithIrsLimit().filter(
    (type) => !getAccountTypeConfig(type).irsLimitKeys?.coverageVariant,
  );
  return [...Map.groupBy(types, getLimitGroup).values()].map((group) => ({
    types: group,
    label: formatList(group.map((type) => getDisplayConfig(type).displayLabel)),
  }));
}

type CategoryOf = typeof accountTypeToPerformanceCategory;
type AccountRow = Added & {
  ownerPersonId: number | null;
  accountType: NonNullable<Parameters<CategoryOf>[0]>;
};
type CategoryRow = Added & { category: ReturnType<CategoryOf> };
type LimitYear = {
  limit: number | null;
  room: number | null;
  /** Why the room isn't known; `over`: more went in than the limit. */
  issue: keyof typeof ROOM_ISSUES | null;
};

/** One person's limit in one ended year, and the room left in it. `accounts` and `categories` are
 *  the year's Performance rows, and `limits` the ones stored for that very year. Null when no
 *  account of the group is or could be the person's that year. */
export function limitYear(
  person: { id: number; dateOfBirth: string },
  { types }: LimitGroup,
  {
    year,
    accounts,
    categories,
    limits,
  }: {
    year: number;
    accounts: readonly AccountRow[];
    categories: readonly CategoryRow[];
    /** null: no tax year is stored for it. */
    limits: Record<string, number> | null;
  },
): LimitYear | null {
  const inGroup = accounts.filter((r) =>
    types.some((type) => type === r.accountType),
  );
  const own = inGroup.filter((r) => r.ownerPersonId === person.id);
  const unowned = inGroup.some(
    (r) => r.ownerPersonId === null && r.totalContributions !== 0,
  );
  const [type] = types;
  if ((own.length === 0 && !unowned) || type === undefined) return null;
  if (limits === null) return { limit: null, room: null, issue: null };
  const age = ageInYearOf(person.dateOfBirth, year);
  const limit = resolveIrsLimit(type, age, null, limits);

  const category = accountTypeToPerformanceCategory(type);
  const total = categories.find((r) => r.category === category);
  const counted = accounts.filter(
    (r) => accountTypeToPerformanceCategory(r.accountType) === category,
  );
  const apart =
    total !== undefined &&
    Math.abs(ownMoney(total) - sumBy(counted, ownMoney)) >= HALF_CENT;
  const unknown = (issue: LimitYear["issue"]) => ({ limit, room: null, issue });
  if (unowned) return unknown("noOwner");
  if (apart) return unknown("apart");
  if (own.some((r) => ownMoney(r) < 0)) return unknown("employerOverTotal");
  const left = limit - sumBy(own, ownMoney);
  return {
    limit,
    room: Math.max(0, left),
    issue: left <= -HALF_CENT ? "over" : null,
  };
}

/** `open`: a year whose room can still change, so it has none to show here. `noAccount`: a year
 *  with accounts recorded, none of them the person's of this kind. */
export function limitRows(
  { earlier, later }: YearPair<LimitYear>,
  open: Record<"earlier" | "later", boolean>,
  noAccount: Record<"earlier" | "later", boolean>,
): CompareRow[] {
  const limit = compareMoney("irsLimit", ROWS.irsLimit, {
    earlier: earlier && earlier.limit,
    later: later && later.limit,
  });
  const room = compareMoney("roomLeft", ROWS.roomLeft, {
    earlier: open.earlier ? null : earlier && earlier.room,
    later: open.later ? null : later && later.room,
  });
  return [
    { ...limit, noFigure: noAccount },
    {
      ...room,
      noFigure: {
        earlier: open.earlier || noAccount.earlier,
        later: open.later || noAccount.later,
      },
    },
  ];
}
