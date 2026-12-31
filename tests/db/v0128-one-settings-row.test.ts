/**
 * A Retirement Profile's settings become one row, as the restore step runs it: the row the plan
 * read is kept, so no plan moves. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import { ONE_SETTINGS_ROW_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-one-settings-row";
import { expectRestoreReplaySafe } from "./converter-replay";

const settings = (
  id: number,
  person_id: number,
  profile_id: number | null,
) => ({
  id,
  person_id,
  profile_id,
});

const keptIds = (
  people: { id: number; is_primary_user: boolean | number }[],
  rows: ReturnType<typeof settings>[],
) =>
  expectRestoreReplaySafe(CONVERTER, {
    people,
    // The step converts the list it is given in place.
    retirement_settings: [...rows],
  }).retirement_settings!.map((row) => (row as { id: number }).id);

const ALEX_FIRST = [
  { id: 1, is_primary_user: true },
  { id: 2, is_primary_user: false },
];
const SAM_FIRST = [
  { id: 1, is_primary_user: 0 },
  { id: 2, is_primary_user: 1 },
];

describe("one settings row a Retirement Profile", () => {
  it("is the primary person's, in every profile", () => {
    const rows = [
      settings(11, 1, 5),
      settings(12, 2, 5),
      settings(13, 2, 6),
      settings(14, 1, 6),
    ];
    expect(keptIds(ALEX_FIRST, rows)).toEqual([11, 14]);
    // The household that switched keeps what its plan reads today.
    expect(keptIds(SAM_FIRST, rows)).toEqual([12, 13]);
  });

  it("is the lowest person id's where the primary person has none", () => {
    expect(
      keptIds(ALEX_FIRST, [settings(11, 4, 5), settings(12, 3, 5)]),
    ).toEqual([12]);
  });

  it("stays as it is for a profile that has one", () => {
    expect(keptIds(ALEX_FIRST, [settings(11, 2, 5)])).toEqual([11]);
  });
});
