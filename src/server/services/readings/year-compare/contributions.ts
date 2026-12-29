/** The comparison's Contributions section: whose money went into the investment accounts, from the
 *  Performance page's own summary, and the room each person left under the year's IRS limits. */
import { isDiscountBasisEmployerContribution } from "@/lib/config/account-types";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import {
  contributionLimitTitle,
  CONTRIBUTIONS_SAY,
  estimatedSays,
  LIMITS_SAY,
  NO_SPLIT_SAYS,
  ROOM_ISSUES,
  roomStillOpen,
  STOCK_PLAN_SAYS,
} from "@/lib/config/display-labels/year-compare-contributions";
import type { Db } from "@/lib/db";
import {
  comparableLimits,
  contributionRows,
  limitRows,
  limitYear,
} from "@/lib/pure/contributions/year-compare-contributions";
import {
  accountsInYear,
  pairAccountRows,
  type YearPair,
} from "@/lib/pure/investments/year-compare-investments";
import type { CompareSection } from "@/lib/pure/net-worth/year-compare";
import { limitsOf } from "@/lib/pure/tax/resolve-tax-params";
import { formatList } from "@/lib/utils/format-list";
import type { RequestScope } from "@/server/data/request-scope";
import { listContributionLimits } from "@/server/data/tax-tables";
import type { computePerformanceSummary } from "@/server/services/performance/summary";
import { sharedBuilds } from "@/server/services/shared-builds";
import type { HistoricalRow, YearEnd } from "./net-worth";

type Ctx = { db: Db; scope: RequestScope };
type Summary = Awaited<ReturnType<typeof computePerformanceSummary>>;

type People = YearEnd["inputs"]["people"];
type StoredLimits = Awaited<ReturnType<typeof listContributionLimits>>;
// Kept 5 s, as the comparison's other builds are, and dropped by any write.
const limitBuilds = sharedBuilds<StoredLimits>(5_000);

/** What each year has: its accounts, its category totals and the limits stored for it. An `untyped`
 *  year has no money in to show, so its accounts are left out. */
function readYears(
  years: YearPair<HistoricalRow>,
  { annualRows, accountRows }: Summary,
  untyped: ReadonlySet<number>,
  contributionLimits: StoredLimits,
) {
  const read = (row: HistoricalRow | null) =>
    row && {
      year: row.year,
      accounts: untyped.has(row.year)
        ? []
        : accountsInYear(accountRows, row.year),
      categories: untyped.has(row.year)
        ? []
        : annualRows.filter((r) => r.year === row.year),
      limits: contributionLimits.some((r) => r.taxYear === row.year)
        ? limitsOf({ contributionLimits }, row.year)
        : null,
    };
  return { earlier: read(years.earlier), later: read(years.later) };
}
type Read = ReturnType<typeof readYears>;

/** Each person's limits, with why a room isn't known. */
function limitGroups(
  { earlier, later }: Read,
  people: People,
  open: Record<"earlier" | "later", boolean>,
) {
  return people.flatMap((person) =>
    comparableLimits().flatMap((group) => {
      const own = {
        earlier: earlier && limitYear(person, group, earlier),
        later: later && limitYear(person, group, later),
      };
      if (!own.earlier?.limit && !own.later?.limit) return [];
      const noAccount = {
        earlier: !!earlier?.accounts.length && own.earlier === null,
        later: !!later?.accounts.length && own.later === null,
      };
      const title = contributionLimitTitle(person.name, group.label);
      const says = (side: "earlier" | "later", year: number | undefined) => {
        const issue = own[side]?.issue;
        return issue && year !== undefined && !open[side]
          ? [ROOM_ISSUES[issue](title, year)]
          : [];
      };
      return [
        {
          id: `limit-${person.id}-${group.types.join("-")}`,
          title,
          rows: limitRows(own, open, noAccount),
          issues: [
            ...says("earlier", earlier?.year),
            ...says("later", later?.year),
          ],
        },
      ];
    }),
  );
}

/** The accounts an employer added money to in either year. */
const matchedAccounts = ({ earlier, later }: Read) =>
  pairAccountRows(earlier?.accounts ?? [], later?.accounts ?? []).filter(
    (pair) =>
      [pair.earlier, pair.later].some(
        (r) => r !== null && r.employerContributions !== 0,
      ),
  );

/** What to know about the amounts added. */
function addedLines(
  both: Read,
  matched: ReturnType<typeof matchedAccounts>,
  rows: ReturnType<typeof contributionRows>,
) {
  const matching = rows.some((r) => r.name === "employerMoney");
  const noSplit = [...rows, ...matched.flatMap(contributionRows)].some(
    (r) => r.name === "employerMoney" && (r.earlier === 0 || r.later === 0),
  );
  const discount = matched
    .flatMap(({ earlier, later }) => [earlier, later])
    .some(
      (r) =>
        r !== null &&
        r.employerContributions !== 0 &&
        isDiscountBasisEmployerContribution(r.accountType, r.subType),
    );
  const estimated = [both.earlier, both.later].flatMap((y) =>
    y?.accounts.some((r) =>
      r.estimatedFields.some(
        (f) => f === "employeeContrib" || f === "employerContributions",
      ),
    )
      ? [String(y.year)]
      : [],
  );
  return [
    ...(matching ? [CONTRIBUTIONS_SAY] : []),
    ...(noSplit ? [NO_SPLIT_SAYS] : []),
    ...(discount ? [STOCK_PLAN_SAYS] : []),
    ...(estimated.length > 0 ? [estimatedSays(formatList(estimated))] : []),
  ];
}

export async function contributionsSection(
  ctx: Ctx,
  years: YearPair<HistoricalRow>,
  performance: Summary,
  untyped: ReadonlySet<number>,
  people: People,
): Promise<CompareSection<"ownMoney" | "employerMoney">> {
  const limits = await limitBuilds.share(ctx.db, ctx.scope.today, () =>
    ctx.scope.load(listContributionLimits),
  );
  const both = readYears(years, performance, untyped, limits);
  const thisYear = ctx.scope.asOf.getFullYear();
  const open = {
    earlier: years.earlier?.year === thisYear,
    later: years.later?.year === thisYear,
  };
  const household = (y: Read["earlier"]) =>
    y?.categories.find((r) => r.category === PERF_CATEGORY_ALL) ?? null;
  const rows = contributionRows({
    earlier: household(both.earlier),
    later: household(both.later),
  });
  const matched = matchedAccounts(both);
  const limited = limitGroups(both, people, open);
  return {
    title: "Contributions",
    rows,
    groups: [
      ...matched.map((pair) => ({
        id: `account-${pair.earlier?.id ?? ""}-${pair.later?.id ?? ""}`,
        title: (pair.later ?? pair.earlier)!.accountLabel,
        rows: contributionRows(pair),
      })),
      ...limited.map(({ id, title, rows: own }) => ({ id, title, rows: own })),
    ],
    notes: [],
    about: [
      ...addedLines(both, matched, rows),
      ...(limited.length > 0 ? [LIMITS_SAY] : []),
      ...new Set(limited.flatMap((l) => l.issues)),
    ],
    ...(limited.length > 0 &&
      (open.earlier || open.later) && {
        see: {
          says: roomStillOpen(thisYear),
          page: "Contributions page",
          href: "/contributions",
        },
      }),
  };
}
