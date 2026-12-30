/** Each person's contributions per account as the Contributions page shows them (Projected), the
 *  money in so far and the room under each IRS limit, and their pay and saved in every view, which
 *  the savings rate's per-person rate reads. It reads the summary the savings rate reads and
 *  recomputes nothing. */
import {
  categoriesWithIrsLimit,
  getDisplayConfig,
  getLimitGroup,
} from "@/lib/config/account-types";
import { formatList } from "@/lib/utils/format-list";
import { safeDivide, sumBy } from "@/lib/utils/math";
import { cardsIn } from "./ended-job-money";
import type { AccountTypeSnapshot } from "./summary.types";
import type { ViewAwareTotals } from "./view-metrics";
import type { ViewMode } from "./view-mode";

type PersonTotals = Pick<
  ViewAwareTotals,
  | "compensation"
  | "retirementWithoutMatch"
  | "retirementWithMatch"
  | "portfolioWithoutMatch"
  | "portfolioWithMatch"
>;

/** One person's pay and saved in one view, by group, joint accounts left out. */
export const personSavedIn = (v: PersonTotals) => ({
  pay: v.compensation,
  retirement: {
    withoutMatch: v.retirementWithoutMatch,
    withMatch: v.retirementWithMatch,
  },
  portfolio: {
    withoutMatch: v.portfolioWithoutMatch,
    withMatch: v.portfolioWithMatch,
  },
});

export type PersonSaved = ReturnType<typeof personSavedIn>;

/** One person's pay and saved in each view. */
function personSavedOf({ views }: { views: Record<ViewMode, PersonTotals> }) {
  return {
    projected: personSavedIn(views.projected),
    blended: personSavedIn(views.blended),
    ytd: personSavedIn(views.ytd),
  };
}

/** A person's own savings rate in one view at the switches: saved ÷ pay, 0 with no pay. */
export function personSavingsRate(
  saved: PersonSaved,
  switches: { excludeMatch: boolean; includePortfolio: boolean },
) {
  const side = switches.excludeMatch ? "withoutMatch" : "withMatch";
  const portfolio = switches.includePortfolio ? saved.portfolio[side] : 0;
  const total = saved.retirement[side] + portfolio;
  return safeDivide(total, saved.pay, 0);
}

type Account = Pick<
  AccountTypeSnapshot,
  | "accountType"
  | "categoryKey"
  | "parentCategory"
  | "employeeContrib"
  | "employerMatch"
  | "payrollDeductedContrib"
  | "nonPayrollContrib"
  | "bonusContrib"
  | "endedJob"
  | "limit"
  | "overBy"
  | "medicareNote"
  | "soFar"
  | "views"
>;

type Summary = {
  people: {
    person: { id: number; name: string };
    accountTypes: Account[];
    totals: {
      views: Record<
        ViewMode,
        PersonTotals &
          Pick<ViewAwareTotals, "totalWithoutMatch" | "totalWithMatch">
      >;
    };
    /** Null when the person has no current job with pay: only their own rows can have cards. */
    result: unknown;
  }[];
  jointAccountTypes: Account[];
  jointTotals: { totalWithoutMatch: number; totalWithMatch: number };
  /** The summary's notes: rows it counts as $0 or leaves out. */
  unknownTypeNotes: string[];
};

/** A card's money in so far this year, as its Year to date view shows it, with its marks. The
 *  amounts are null when none of it is recorded: missing, never $0. */
function moneySoFarOf({ soFar, views }: Account) {
  const { employeeContrib, employerMatch } = views.ytd;
  return {
    ...soFar,
    money:
      soFar.notRecorded === "all"
        ? null
        : { employee: employeeContrib, employerMatch },
  };
}

/** Each IRS limit a person's cards are held to, once however many cards share it, and the room each
 *  of them shows under it: an ended job's money fills it too. The room today is null while money on
 *  the limit isn't recorded, as the page shows no bar there. */
function limitsOf(cards: readonly Account[]) {
  const groups = Map.groupBy(categoriesWithIrsLimit(), getLimitGroup).values();
  return [...groups].flatMap((types) => {
    const isUnknown = cards.some(
      (a) =>
        types.some((type) => type === a.categoryKey) &&
        a.soFar.notRecorded === "all",
    );
    const held = types.flatMap((type) => {
      const ofType = cards.filter((a) => a.categoryKey === type && a.limit > 0);
      // An ended job's line holds no overage or Medicare note, so a current card is read first.
      const card = ofType.find((a) => !a.endedJob) ?? ofType[0];
      return card ? [{ type, card }] : [];
    });
    const [first] = held;
    if (!first) return [];
    const { limit, views, medicareNote } = first.card;
    return [
      {
        label: formatList(
          held.map(({ type }) => getDisplayConfig(type).displayLabel),
        ),
        limit,
        roomAfterPlan: views.projected.fundingMissing,
        roomToday: isUnknown ? null : views.ytd.fundingMissing,
        overBy: sumBy(held, ({ card }) => card.overBy),
        ...(medicareNote && { medicareNote }),
      },
    ];
  });
}

/** One account group's figures, as its Contributions card shows them. */
function accountOf(a: Account) {
  return {
    /** The card's label: an account type's, or the linked Performance account's name. */
    label: a.accountType,
    accountType: a.categoryKey,
    parentCategory: a.parentCategory,
    employee: a.employeeContrib,
    throughPayroll: a.payrollDeductedContrib,
    outsidePayroll: a.nonPayrollContrib,
    fromBonus: a.bonusContrib,
    employerMatch: a.employerMatch,
    soFar: moneySoFarOf(a),
  };
}

export type ContributionsReading = ReturnType<typeof contributionsReadingOf>;

export function contributionsReadingOf(summary: Summary) {
  return {
    people: summary.people.map((p) => {
      const accounts = cardsIn(p.accountTypes, "projected").map(accountOf);
      return {
        personId: p.person.id,
        name: p.person.name,
        status:
          p.result === null && accounts.length === 0
            ? ("noActiveJob" as const)
            : ("counted" as const),
        accounts,
        /** An ended job's money this year, or a switched-off contribution's: nothing more goes in. */
        pastAccounts: p.accountTypes
          .filter((a) => a.endedJob)
          .map((a) => ({ label: a.accountType, soFar: moneySoFarOf(a) })),
        limits: limitsOf(p.accountTypes),
        totalWithoutMatch: p.totals.views.projected.totalWithoutMatch,
        totalWithMatch: p.totals.views.projected.totalWithMatch,
        views: personSavedOf(p.totals),
      };
    }),
    joint: {
      accounts: summary.jointAccountTypes.map(accountOf),
      totalWithoutMatch: summary.jointTotals.totalWithoutMatch,
      totalWithMatch: summary.jointTotals.totalWithMatch,
    },
    notes: summary.unknownTypeNotes,
  };
}
