/** An employer match saved below 0 becomes one worth $0, which is what every figure counts it as. */
// No import from migration-converters.ts, which registers this one.
import {
  EMPLOYER_MATCH_TYPE_VALUES,
  type EmployerMatchType,
} from "../../config/enum-values";
import {
  hasNegativeMatch,
  mergedMatchRate,
  readStoredMatch,
  type StoredMatch,
} from "../../pure/contributions/contribution-amount";
import { PERCENT_MATCH, effectiveMatchType } from "../../utils/match-rate";
import { toNumber } from "../../utils/numbers";
import {
  isRow,
  jsonObject,
  noteWhere,
  type Row,
  type Update,
} from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const ACCOUNTS = "contribution_accounts";
const PROFILES = "contribution_profiles";
const FIELDS = "contribution_active_fields";

/** A row's terms, each present, so an entry merges onto them as onto the row. */
type Terms = Required<StoredMatch>;

/** Match fields as terms; null for a type this version doesn't know. */
function termsOf(
  type: unknown,
  value: unknown,
  rate: unknown,
  cap: unknown,
): Terms | null {
  const known = EMPLOYER_MATCH_TYPE_VALUES.find(
    (t): t is EmployerMatchType => t === (type ?? "none"),
  );
  if (!known) return null;
  const stored = (v: unknown) =>
    typeof v === "string" || typeof v === "number" ? v : null;
  return {
    employerMatchType: known,
    employerMatchValue: stored(value),
    employerMatchRate: stored(rate),
    employerMaxMatchPct: stored(cap),
  };
}

const rowTerms = (row: Row) =>
  termsOf(
    row["employer_match_type"],
    row["employer_match_value"],
    row["employer_match_rate"],
    row["employer_max_match_pct"],
  );

/** An account's terms with a profile entry over them, as entry-match.ts merges the two. A null
 *  field sets nothing: the app's read (stored-active-fields.ts) leaves it out of the entry. */
function mergedTerms(account: Terms, entry: Row): Terms | null {
  const set = Object.fromEntries(
    Object.entries(entry).filter(([, value]) => value !== null),
  );
  const own = (key: "employerMatchValue" | "employerMaxMatchPct") =>
    Object.hasOwn(set, key) ? set[key] : account[key];
  return termsOf(
    effectiveMatchType(set, account.employerMatchType),
    own("employerMatchValue"),
    mergedMatchRate(account, set),
    own("employerMaxMatchPct"),
  );
}

/** Terms below 0 as terms worth $0. The type stays: with none, a second split's match would start
 *  to count, and a joint percent row would stop reading $0. */
function atZero(terms: Terms): Terms {
  if (terms.employerMatchType !== PERCENT_MATCH)
    return { ...terms, employerMatchValue: "0" };
  const capIsBelowZero = toNumber(terms.employerMaxMatchPct) < 0;
  return {
    ...terms,
    employerMatchValue: null,
    employerMatchRate: "0",
    employerMaxMatchPct: capIsBelowZero ? null : terms.employerMaxMatchPct,
  };
}

function isWorthZero(terms: Terms): boolean {
  const match = readStoredMatch(terms);
  return match.kind === "flat"
    ? match.perYear === 0
    : match.kind === "percent_of_contribution" && match.rate === 0;
}

const reads = (terms: Terms) => JSON.stringify(readStoredMatch(terms));

/** An entry that says a $0 match itself. */
function entryAtZero(entry: Row, terms: Terms): Row {
  if (terms.employerMatchType !== PERCENT_MATCH)
    return { ...entry, employerMatchValue: "0" };
  const { employerMatchValue: _whole, ...rest } = entry;
  const capIsBelowZero = toNumber(terms.employerMaxMatchPct) < 0;
  return {
    ...rest,
    employerMatchRate: "0",
    ...(capIsBelowZero && { employerMaxMatchPct: "0" }),
  };
}

/** An entry that says the terms it borrowed from its account's row. */
function entryWithTerms(entry: Row, terms: Terms): Row {
  const percent = terms.employerMatchType === PERCENT_MATCH;
  return {
    ...entry,
    ...(percent && terms.employerMatchRate !== null
      ? { employerMatchRate: terms.employerMatchRate }
      : { employerMatchValue: terms.employerMatchValue }),
    ...(percent &&
      terms.employerMaxMatchPct !== null && {
        employerMaxMatchPct: terms.employerMaxMatchPct,
      }),
  };
}

/** A profile entry once its account's terms went from `before` to `after`, so the two together
 *  still count for what they did; the same entry when nothing has to change. */
function entryAfter(entry: Row, before: Terms, after: Terms): Row {
  const was = mergedTerms(before, entry);
  const now = mergedTerms(after, entry);
  if (!was || !now) return entry;
  if (hasNegativeMatch(was))
    return isWorthZero(now) ? entry : entryAtZero(entry, was);
  return reads(was) === reads(now) ? entry : entryWithTerms(entry, was);
}

/** The terms as columns, only those that changed. */
function changedColumns(before: Terms, after: Terms): Row {
  const columns = {
    employer_match_value: "employerMatchValue",
    employer_match_rate: "employerMatchRate",
    employer_max_match_pct: "employerMaxMatchPct",
  } as const;
  return Object.fromEntries(
    Object.entries(columns)
      .filter(([, key]) => before[key] !== after[key])
      .map(([column, key]) => [column, after[key]]),
  );
}

// Gated on a match its reader takes as below 0: a replay finds none.
export const HELD_MATCH_CONVERTER = {
  tables: [ACCOUNTS, PROFILES],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates: Update[] = [];
    const places: string[] = [];
    const accounts = rowsOf(tables, ACCOUNTS).flatMap((row) => {
      const before = rowTerms(row);
      if (!before) return [];
      const after = hasNegativeMatch(before) ? atZero(before) : before;
      return [{ id: Number(row["id"]), before, after }];
    });
    for (const { id, before, after } of accounts) {
      if (before === after) continue;
      const set = changedColumns(before, after);
      updates.push({ table: ACCOUNTS, id, set });
      places.push(`${ACCOUNTS} ${id} ${Object.keys(set).join(", ")}`);
    }
    for (const profile of rowsOf(tables, PROFILES)) {
      const fields = jsonObject(profile[FIELDS]);
      const entries = fields?.["contributionAccounts"];
      if (!isRow(entries)) continue;
      const changed: Row = {};
      for (const { id, before, after } of accounts) {
        const entry = entries[String(id)];
        if (!isRow(entry)) continue;
        const next = entryAfter(entry, before, after);
        if (next !== entry) changed[String(id)] = next;
      }
      if (Object.keys(changed).length === 0) continue;
      const id = Number(profile["id"]);
      updates.push({
        table: PROFILES,
        id,
        set: {
          [FIELDS]: {
            ...fields,
            contributionAccounts: { ...entries, ...changed },
          },
        },
      });
      places.push(
        `${PROFILES} ${id} ${FIELDS} (${ACCOUNTS} ${Object.keys(changed).join(", ")})`,
      );
    }
    return {
      updates,
      notes: [
        noteWhere(
          "saved employer matches below 0 set to a match of $0",
          places,
        ),
      ],
    };
  },
} as const;
