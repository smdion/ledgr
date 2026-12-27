/** A snapshot's rows grouped by account: one group per tracked account, and one per
 *  institution and type for rows with none. */
import { describe, expect, it } from "vitest";
import {
  groupByPerformanceAccount,
  type SnapshotAccountWithPerf,
} from "@/app/(dashboard)/portfolio/snapshot-rows";

const row = (
  id: number,
  over: Partial<SnapshotAccountWithPerf>,
): SnapshotAccountWithPerf => ({
  id,
  institution: "Acme",
  taxType: "afterTax",
  accountType: "brokerage",
  subType: null,
  label: null,
  amount: 0,
  ownerPersonId: null,
  ownerName: null,
  performanceAccountId: null,
  trackedAccountName: null,
  perfAccountType: null,
  perfOwnerPersonId: null,
  ...over,
});

describe("groupByPerformanceAccount", () => {
  it("names a group of unlinked rows by its type, whatever its first row's label or sub-type", () => {
    const groups = groupByPerformanceAccount([
      row(1, { subType: "ESPP", label: "Work", amount: 5_000 }),
      row(2, { amount: 20_000 }),
    ]);
    expect(groups.map((g) => [g.perfName, g.total])).toEqual([
      ["Brokerage (Acme)", 25_000],
    ]);
  });

  it("names a tracked account's group by the server's name", () => {
    const [group] = groupByPerformanceAccount([
      row(1, {
        performanceAccountId: 7,
        trackedAccountName: "Joint Old Brokerage (Acme)",
      }),
    ]);
    expect(group!.perfName).toBe("Joint Old Brokerage (Acme)");
  });
});
