/** The comparison's Pay section: each person's salary and bonus as Historical shows them, and the
 *  take-home estimate a year's close recorded. The Dashboard has the year in progress's. */
import {
  notedAtClose,
  payRateSays,
  TAKE_HOME_NO_CHANGE,
  TAKE_HOME_SAYS,
  takeHomeGapSays,
  takeHomeNowSays,
  takeHomeTaxYearSays,
  takeHomeUnreadableSays,
} from "@/lib/config/display-labels/year-compare-pay";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { readCloseTakeHome } from "@/lib/db/stored-close-take-home";
import {
  personPayRows,
  takeHomeRow,
} from "@/lib/pure/household/year-compare-pay";
import { personPayByYear } from "@/lib/pure/household/year-income";
import type { CompareSection } from "@/lib/pure/net-worth/year-compare";
import type { RequestScope } from "@/server/data/request-scope";
import { loadYearGross } from "@/server/services/net-worth/year-gross-income";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { sharedBuilds } from "@/server/services/shared-builds";
import type { HistoricalRow, YearEnd } from "./net-worth";

type Ctx = { db: Db; scope: RequestScope };
type Years = Record<"earlier" | "later", HistoricalRow | null>;
type TakeHome = ReturnType<typeof readCloseTakeHome>;

/** The pay records of every year; with `thisYear`, this year's pay on the active Salary Profile:
 *  `live`, the year-end rows' own, which a year closed already doesn't have. */
async function loadPay(
  { db, scope }: Ctx,
  live: YearEnd["inputs"]["gross"],
  thisYear: boolean,
) {
  const [salaries, closes, gross] = await Promise.all([
    db.select().from(schema.historicalSalaries),
    db
      .select({
        year: schema.yearCloseRecords.year,
        record: schema.yearCloseRecords.record,
      })
      .from(schema.yearCloseRecords),
    thisYear && !live
      ? loadEffectiveSalaryProfile(db, null).then((active) =>
          loadYearGross({ db, load: scope.load }, active, scope.asOf),
        )
      : live,
  ]);
  const currentYear = scope.asOf.getFullYear();
  const perPerson = (thisYear && gross?.perPerson) || [];
  const typed = new Set(
    salaries.filter((r) => r.year === currentYear).map((r) => r.personId),
  );
  const pay = personPayByYear(salaries, currentYear, perPerson);
  return {
    /** Without anyone who has no job and no recorded pay: that is missing, not $0. */
    paid: pay.filter(({ recorded }) => recorded),
    /** Whether this year's pay is a job's yearly rate for anyone, not typed on Historical. */
    onRate: perPerson.some(
      ({ person, income }) => income?.recorded && !typed.has(person.id),
    ),
    closes,
  };
}
// Kept 5 s, as the comparison's other builds are, and dropped by any write.
const payBuilds = sharedBuilds<Awaited<ReturnType<typeof loadPay>>>(5_000);

/** What a year's estimate leaves out, or that it can't be read. */
function takeHomeNotes({ year }: HistoricalRow, read: TakeHome) {
  if (read === null) return [];
  if (read === "unreadable") return [takeHomeUnreadableSays(year)];
  return read.leftOut.flatMap(({ person, why }) =>
    why.map((gap) => takeHomeGapSays(year, person, gap)),
  );
}

/** The tax tables a year's estimate used, when they are another year's, and its own notes. */
function estimateLines({ year }: HistoricalRow, read: TakeHome) {
  if (read === null || read === "unreadable") return [];
  const { taxYear, notes } = read;
  return [
    ...(taxYear === year ? [] : [takeHomeTaxYearSays(year, taxYear)]),
    ...notes.map((note) => notedAtClose(year, note)),
  ];
}

export async function paySection(
  ctx: Ctx,
  { earlier, later }: Years,
  { people, gross }: YearEnd["inputs"],
): Promise<CompareSection<"takeHome">> {
  const currentYear = ctx.scope.asOf.getFullYear();
  const shown = [earlier, later].filter((row) => row !== null);
  const open = shown.find((row) => row.isCurrent);
  const thisYear = shown.some((row) => row.year === currentYear);
  const pay = await payBuilds.share(
    ctx.db,
    JSON.stringify([ctx.scope.today, thisYear]),
    () => loadPay(ctx, gross, thisYear),
  );

  const reads = shown.map((row) => {
    const close = pay.closes.find(({ year }) => year === row.year);
    const closed = !row.isCurrent && !row.notClosed;
    return {
      row,
      read: close && closed ? readCloseTakeHome(close.record) : null,
    };
  });
  const estimateOf = (row: HistoricalRow | null) => {
    const read = reads.find((r) => r.row === row)?.read ?? null;
    return read === "unreadable" ? null : read;
  };
  const estimates = { earlier: estimateOf(earlier), later: estimateOf(later) };
  const takeHome = takeHomeRow(estimates);

  const groups = people.flatMap((person) => {
    const inYear = (row: HistoricalRow | null) =>
      pay.paid.find((p) => p.personId === person.id && p.year === row?.year) ??
      null;
    const own = { earlier: inYear(earlier), later: inYear(later) };
    return own.earlier || own.later
      ? [
          {
            id: `person-${person.id}`,
            title: person.name,
            rows: personPayRows(own),
          },
        ]
      : [];
  });
  return {
    title: "Pay",
    rows: [
      {
        ...takeHome,
        noFigure: {
          earlier: earlier !== null && earlier === open,
          later: later !== null && later === open,
        },
      },
    ],
    groups,
    notes: [
      ...new Set(reads.flatMap(({ row, read }) => takeHomeNotes(row, read))),
    ],
    about: [
      TAKE_HOME_SAYS,
      ...(estimates.earlier && estimates.later && takeHome.change === null
        ? [TAKE_HOME_NO_CHANGE]
        : []),
      ...new Set(reads.flatMap(({ row, read }) => estimateLines(row, read))),
      ...(pay.onRate ? [payRateSays(currentYear)] : []),
    ],
    ...(open && {
      see: { says: takeHomeNowSays(open.year), page: "Dashboard", href: "/" },
    }),
  };
}
