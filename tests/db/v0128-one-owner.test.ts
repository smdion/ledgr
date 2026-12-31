/** Joint contributions to limited accounts, as the restore step gives them one owner. Invented rows. */
import { describe, it, expect } from "vitest";
import { ONE_OWNER_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-one-owner";
import { expectRestoreReplaySafe } from "./converter-replay";

const row = (id: number, fields: Record<string, unknown> = {}) => ({
  id,
  account_type: "hsa",
  parent_category: "Retirement",
  person_id: null,
  job_id: null,
  performance_account_id: null,
  ownership: "joint",
  employer_match_type: "none",
  is_active: true,
  ...fields,
});
const HOUSEHOLD = {
  people: [
    { id: 1, is_primary_user: false },
    { id: 2, is_primary_user: true },
  ],
  jobs: [{ id: 7, person_id: 1 }],
  performance_accounts: [
    { id: 8, owner_person_id: 1 },
    { id: 9, owner_person_id: null },
  ],
};

describe("a contribution to a limited account has one owner", () => {
  it("its job's person, else its account's owner, else the primary person; a brokerage stays joint", () => {
    const tables = expectRestoreReplaySafe(CONVERTER, {
      ...structuredClone(HOUSEHOLD),
      contribution_accounts: [
        row(1, { job_id: 7, performance_account_id: 9 }),
        row(2, { performance_account_id: 8 }),
        row(3, { performance_account_id: 9 }),
        row(4),
        row(5, { account_type: "brokerage" }),
        row(6, { person_id: 1, ownership: "individual" }),
      ],
    });
    expect(
      (tables["contribution_accounts"] as Record<string, unknown>[]).map(
        (r) => [r["id"], r["person_id"], r["ownership"]],
      ),
    ).toEqual([
      [1, 1, "individual"],
      [2, 1, "individual"],
      [3, 2, "individual"],
      [4, 2, "individual"],
      [5, null, "joint"],
      [6, 1, "individual"],
    ]);
  });

  it("one that would give a person a second match without a job stays, and the log names it", () => {
    const matched = { employer_match_type: "percent_of_contribution" };
    const tables = {
      ...structuredClone(HOUSEHOLD),
      contribution_accounts: [
        row(1, { ...matched, person_id: 2, ownership: "individual" }),
        row(2, matched),
      ],
    };
    const { updates, notes } = CONVERTER.convert(tables);
    expect(updates).toEqual([]);
    expect(notes.at(-1)).toMatch(/1 left with none.*: 2$/);
  });
});
