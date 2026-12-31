/** A contribution to an account the IRS limits gets its one owner: by law such an account has one,
 *  and a save asks for it. An older version's row can still be joint. */
// No import from migration-converters.ts, which registers this one.
import { asBool, isEmpty, type Row, type Update } from "./converter-rows";
import { primaryPersonId, rowsOf } from "./v0112-retirement-one-source";

const CONTRIBUTIONS = "contribution_accounts";
const JOBS = "jobs";
const ACCOUNTS = "performance_accounts";
const PEOPLE = "people";

/** The limited account types when the joint ones could be saved. A literal: what a backup holds
 *  doesn't follow later changes to the account types. */
const LIMITED = new Set(["401k", "403b", "ira", "hsa"]);

/** The match a person can hold once per type and category without a job
 *  (`contribution_accounts_person_match_unq`). */
const matchKey = (row: Row, personId: unknown) =>
  row["employer_match_type"] !== "none" &&
  isEmpty(row["job_id"]) &&
  asBool(row["is_active"]) === true
    ? [personId, row["account_type"], row["parent_category"]].join(":")
    : null;

// Gated on structure: a limited row with no person. The save check lets none back in.
export const ONE_OWNER_CONVERTER = {
  tables: [CONTRIBUTIONS, JOBS, ACCOUNTS, PEOPLE],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const byId = (table: string) =>
      new Map(rowsOf(tables, table).map((r) => [Number(r["id"]), r]));
    const jobs = byId(JOBS);
    const accounts = byId(ACCOUNTS);
    const primary = primaryPersonId(rowsOf(tables, PEOPLE));
    /** The person whose job pays it, else the linked account's owner, else the primary person. */
    const ownerOf = (row: Row) =>
      [
        jobs.get(Number(row["job_id"]))?.["person_id"],
        accounts.get(Number(row["performance_account_id"]))?.[
          "owner_person_id"
        ],
        primary,
      ].find((id) => !isEmpty(id));
    const rows = rowsOf(tables, CONTRIBUTIONS);
    const matches = new Set(
      rows
        .filter((row) => !isEmpty(row["person_id"]))
        .map((row) => matchKey(row, row["person_id"])),
    );
    const updates: Update[] = [];
    const left: string[] = [];
    for (const row of rows) {
      if (
        !isEmpty(row["person_id"]) ||
        !LIMITED.has(String(row["account_type"]))
      )
        continue;
      const owner = ownerOf(row);
      const match = matchKey(row, owner);
      if (owner === undefined || (match !== null && matches.has(match))) {
        left.push(String(row["id"]));
        continue;
      }
      matches.add(match);
      updates.push({
        table: CONTRIBUTIONS,
        id: Number(row["id"]),
        set: { person_id: owner, ownership: "individual" },
      });
    }
    const notes = [
      `${updates.length} contributions to limited accounts given their one owner`,
    ];
    if (left.length > 0)
      notes.push(
        `${left.length} left with none, for that person already has a match on that type: ${left.join(", ")}`,
      );
    return { updates, notes };
  },
} as const;
