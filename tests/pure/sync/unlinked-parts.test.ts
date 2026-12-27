import { describe, expect, it } from "vitest";
import { partsNotSent } from "@/lib/pure/sync/unlinked-parts";

const part = (id: number, ownerPersonId: number, balance: number) => ({
  localId: `performance:${id}`,
  label: `Account ${id} (${ownerPersonId})`,
  performanceAccountId: id,
  ownerPersonId,
  balance,
});
const link = (ownerPersonId: number, syncDirection: "pull" | "push") => ({
  localName: "Account 1",
  performanceAccountId: 1,
  ownerPersonId,
  remoteAccountId: `remote-${ownerPersonId}`,
  syncDirection,
});

describe("partsNotSent", () => {
  const parts = [part(1, 1, 30_000), part(1, 2, 20_000)];

  it("leaves out an empty part, and one linked to pull", () => {
    expect(partsNotSent([link(1, "push")], [parts[0]!, part(1, 2, 0)])).toEqual(
      [],
    );
    expect(partsNotSent([link(1, "push"), link(2, "pull")], parts)).toEqual([]);
  });

  it("names nothing when the account only pulls", () => {
    expect(partsNotSent([link(1, "pull")], parts)).toEqual([]);
  });
});
