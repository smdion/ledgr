/** Budget-app links that only read, as the restore step converts them. Invented rows only. */
import { describe, it, expect } from "vitest";
import { LINK_DIRECTIONS_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-link-directions";
import { expectRestoreReplaySafe } from "./converter-replay";

const link = (localId: string, syncDirection: string, typed = {}) => ({
  localId,
  localName: `Example ${localId}`,
  remoteAccountId: `r-${localId}`,
  syncDirection,
  ...typed,
});
const STORED = [
  link("asset:1", "push", { assetId: 1 }),
  link("asset:2", "both", { assetId: 2 }),
  link("mortgage:3:loanBalance", "both", { loanId: 3 }),
  link("mortgage:3:propertyValue", "push", { loanId: 3 }),
  link("asset:4", "pull", { assetId: 4 }),
  link("performance:5", "both", { performanceAccountId: 5 }),
  link("performance:6", "pull"),
];
const AFTER = [
  link("asset:2", "pull", { assetId: 2 }),
  link("mortgage:3:loanBalance", "pull", { loanId: 3 }),
  link("asset:4", "pull", { assetId: 4 }),
  link("performance:5", "both", { performanceAccountId: 5 }),
  link("performance:6", "pull"),
];

describe("budget-app links that only read", () => {
  it.each([
    ["a value", STORED],
    ["text", JSON.stringify(STORED)],
  ])(
    '"push" goes, "both" becomes "pull", an investment account\'s stays (JSON as %s)',
    (_, account_mappings) => {
      const tables = expectRestoreReplaySafe(CONVERTER, {
        api_connections: [
          { id: 1, account_mappings },
          { id: 2, account_mappings: null },
        ],
      });
      const [first, second] = tables["api_connections"] as Record<
        string,
        unknown
      >[];
      const stored = first!["account_mappings"];
      expect(typeof stored === "string" ? JSON.parse(stored) : stored).toEqual(
        AFTER,
      );
      expect(second!["account_mappings"]).toBeNull();
    },
  );
});
