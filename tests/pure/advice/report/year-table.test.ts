/* eslint-disable no-restricted-syntax -- as unknown as casts required to build minimal EngineDecumulationYear fixtures without satisfying every unrelated field of the full engine type */
import { describe, it, expect } from "vitest";
import { buildYearTableRows } from "@/lib/pure/advice/report/year-table";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types/index";

const noopDeflate = (v: number) => v;

function decumYear(
  overrides: Partial<EngineDecumulationYear> = {},
): EngineDecumulationYear {
  return {
    year: 2040,
    age: 65,
    phase: "decumulation",
    totalWithdrawal: 50000,
    taxCost: 5000,
    rmdOverrodeRouting: false,
    irmaaCost: 0,
    rothConversionAmount: 0,
    ...overrides,
  } as unknown as EngineDecumulationYear;
}

describe("buildYearTableRows", () => {
  it("formats withdrawal and tax as currency", () => {
    const rows = buildYearTableRows([decumYear()], noopDeflate);
    expect(rows[0]).toMatchObject({
      year: 2040,
      age: 65,
      withdrawal: "$50,000.00",
      taxCost: "$5,000.00",
      flags: [],
    });
  });

  it("flags an RMD-forced year", () => {
    const rows = buildYearTableRows(
      [decumYear({ rmdOverrodeRouting: true })],
      noopDeflate,
    );
    expect(rows[0]!.flags).toEqual(["Required withdrawal"]);
  });

  it("collects multiple flags for the same year", () => {
    const rows = buildYearTableRows(
      [
        decumYear({
          irmaaCost: 500,
          rothConversionAmount: 10000,
        }),
      ],
      noopDeflate,
    );
    expect(rows[0]!.flags).toEqual(["Medicare surcharge", "Roth conversion"]);
  });

  it("produces no flags for an unremarkable year", () => {
    const rows = buildYearTableRows([decumYear()], noopDeflate);
    expect(rows[0]!.flags).toHaveLength(0);
  });
});
