// Filing status: the status the tax return files as, and the W-4 Step 1(c) box (a withholding
// choice); they share three spellings (the return adds QSS), so each type carries a marker. Also: filing-status.schema.ts
// (Zod), lib/pure/tax/filing-status.ts (the chain), server/services/tax/filing-status.ts (this year).

export const RETURN_FILING_STATUS_VALUES = [
  "MFJ",
  "Single",
  "HOH",
  "QSS",
] as const;
/** A return status's spelling: tables keyed by return status (rules, labels) use it. */
export type ReturnFilingStatusSpelling =
  (typeof RETURN_FILING_STATUS_VALUES)[number];
/** The marker is optional, so a literal is either status, but a value
 *  typed W-4 is not a return status. */
export type ReturnFilingStatus = ReturnFilingStatusSpelling & {
  readonly __filing?: "return";
};

/** The rows every per-status tax table has (tax data and the config tables), in order; a
 *  return status reads one through its rules (`survivorRow`, `jointRow`). */
export const TAX_TABLE_ROWS = ["MFJ", "Single", "HOH"] as const;
/** A per-status tax table's row: tables are keyed by it. */
export type FilingStatusKey = (typeof TAX_TABLE_ROWS)[number];

/** Form W-4 Step 2 worksheet line 1g, as Pub 15-T Worksheet 1A prints it (unchanged since
 *  2020; the 2027 edition too): the part of the standard deduction a STANDARD withholding
 *  table leaves out, for the employee to claim. */
export const W4_LINE_1G: Readonly<Record<FilingStatusKey, number>> = {
  MFJ: 12_900,
  Single: 8_600,
  HOH: 8_600,
};

export const W4_FILING_STATUS_VALUES = ["MFJ", "Single", "HOH"] as const;
export type W4FilingStatus = (typeof W4_FILING_STATUS_VALUES)[number] & {
  readonly __filing?: "w4";
};

export type FilingStatusRules = {
  /** People on the return: one, or both spouses on a joint return. */
  readonly peopleOnReturn: 1 | 2;
  /** Filed by someone with no spouse who keeps a home for a dependent (IRC 2(a), 2(b)): another
   *  adult listed is that dependent, such as a child in college, not a partner. */
  readonly keepsHomeForDependent: boolean;
  /** Position in every list of return statuses (pickers). */
  readonly order: number;
  /** The tax-table row for the rules the statute writes "joint return or surviving spouse":
   *  the rate table and basic standard deduction, LTCG, NIIT, the Roth IRA range, the W-4 box. */
  readonly survivorRow: FilingStatusKey;
  /** The row for the rules it writes for a joint return alone (Social Security's base
   *  amounts, Additional Medicare, the senior deduction's phase-out start, IRMAA). */
  readonly jointRow: FilingStatusKey;
  /** IRC 63(f)(3): married or a surviving spouse takes the lower 65+ add-on. */
  readonly marriedAddOn: boolean;
  /** The status the projection's years file as. QSS lasts the two years after the spouse's
   *  death (IRC 2(a)); with no death year, the projection takes the cautious Single. */
  readonly projectionStatus: ReturnFilingStatusSpelling;
};

/** One row per return status. */
export const FILING_STATUS_RULES: Readonly<
  Record<ReturnFilingStatusSpelling, FilingStatusRules>
> = {
  MFJ: {
    peopleOnReturn: 2,
    keepsHomeForDependent: false,
    order: 0,
    survivorRow: "MFJ",
    jointRow: "MFJ",
    marriedAddOn: true,
    projectionStatus: "MFJ",
  },
  Single: {
    peopleOnReturn: 1,
    keepsHomeForDependent: false,
    order: 1,
    survivorRow: "Single",
    jointRow: "Single",
    marriedAddOn: false,
    projectionStatus: "Single",
  },
  HOH: {
    peopleOnReturn: 1,
    keepsHomeForDependent: true,
    order: 2,
    survivorRow: "HOH",
    jointRow: "HOH",
    marriedAddOn: false,
    projectionStatus: "HOH",
  },
  // Qualifying surviving spouse: one person on the return (IRC 2(a)).
  QSS: {
    peopleOnReturn: 1,
    keepsHomeForDependent: true,
    order: 3,
    survivorRow: "MFJ",
    jointRow: "Single",
    marriedAddOn: true,
    projectionStatus: "Single",
  },
};

/** A return status's rules. */
export function filingRules(status: ReturnFilingStatus): FilingStatusRules {
  const key: ReturnFilingStatusSpelling = status;
  return FILING_STATUS_RULES[key];
}

/** A per-status tax table's entry for a rule written "joint return or surviving spouse". */
export function survivorTable<V>(
  table: Readonly<Record<FilingStatusKey, V>>,
  status: ReturnFilingStatus,
): V {
  return table[filingRules(status).survivorRow];
}

/** A per-status tax table's entry for a rule written for a joint return alone. */
export function jointTable<V>(
  table: Readonly<Record<FilingStatusKey, V>>,
  status: ReturnFilingStatus,
): V {
  return table[filingRules(status).jointRow];
}

/** The statuses a projection's years file as (QSS ends after two years), in `order`. */
export const PROJECTION_FILING_STATUSES: readonly ReturnFilingStatus[] =
  RETURN_FILING_STATUS_VALUES.filter(
    (s) => FILING_STATUS_RULES[s].projectionStatus === s,
  );

/** Every return status, in `order`. */
export const FILING_STATUS_ORDER: readonly ReturnFilingStatus[] = [
  ...RETURN_FILING_STATUS_VALUES,
].sort(
  (a, b) =>
    filingTable(FILING_STATUS_RULES, a).order -
    filingTable(FILING_STATUS_RULES, b).order,
);

/** The filing-status upgrade marker's values: the status was filled from a W-4
 *  and isn't confirmed yet, or there is nothing to confirm. */
export const FILING_STATUS_UPGRADE_VALUES = ["fromW4", "settled"] as const;

/** A stored or sent value as a return status; null when it isn't one. */
export function parseReturnFilingStatus(
  value: unknown,
): ReturnFilingStatus | null {
  return RETURN_FILING_STATUS_VALUES.find((s) => s === value) ?? null;
}

/** A person as the return's rules read them. */
export type ReturnPerson = {
  readonly id: number;
  /** null: unknown, so never read as the spouse while someone else is listed. */
  readonly birthYear: number | null;
  /** The household's primary person (getPrimaryPerson). With nobody marked, the first listed. */
  readonly isPrimary?: boolean | undefined;
};

/** The household's couple, in `people`'s order: the primary person, and whoever is nearest their
 *  age. A parent or a child listed beside a partner is a generation away, so they aren't taken for
 *  the partner. One person alone is just them. */
export function householdCouple<P>(
  people: readonly P[],
  read: (p: P) => Omit<ReturnPerson, "id">,
): P[] {
  const primary = people.find((p) => read(p).isPrimary) ?? people[0];
  if (primary === undefined) return [];
  const primaryYear = read(primary).birthYear;
  const yearsApart = (p: P) => {
    const { birthYear } = read(p);
    return birthYear === null || primaryYear === null
      ? Number.MAX_SAFE_INTEGER
      : Math.abs(birthYear - primaryYear);
  };
  const [partner] = people
    .filter((p) => p !== primary)
    .toSorted((a, b) => yearsApart(a) - yearsApart(b));
  return people.filter((p) => p === primary || p === partner);
}

/** The two spouses on a joint return: the household's couple. null on a one-person return, and
 *  with fewer than two people. */
export function spousePair<P>(
  status: ReturnFilingStatus | null | undefined,
  people: readonly P[],
  read: (p: P) => Omit<ReturnPerson, "id">,
): readonly [P, P] | null {
  if (status == null || filingRules(status).peopleOnReturn !== 2) return null;
  const [a, b] = householdCouple(people, read);
  return a !== undefined && b !== undefined ? [a, b] : null;
}

/** The ids of the joint return's two spouses (spousePair); none without a pair. Only they join
 *  pay for a spousal IRA (IRC 219(c)) or share a family HSA limit (223(b)(5)). */
export function returnSpouses(
  filingStatus: string | null,
  people: readonly ReturnPerson[],
): number[] {
  const status = parseReturnFilingStatus(filingStatus);
  const pair = spousePair(status, people, (p) => p);
  return pair ? pair.map((p) => p.id) : [];
}

/** A table keyed by return status (rules, labels): a status's entry, either kind. */
export function filingTable<V>(
  table: Readonly<Record<ReturnFilingStatusSpelling, V>>,
  status: ReturnFilingStatus | W4FilingStatus,
): V {
  const key: ReturnFilingStatusSpelling = status;
  return table[key];
}
