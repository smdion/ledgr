/**
 * projectionContributionSpecs: the account a spec is named from. A row with
 * no stored parent holds Retirement money (`moneyParent`), so it never
 * matches a Portfolio account of the same category (display name only).
 */
import "../../../helpers/setup-mocks";
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/pure/contributions/display-specs", () => ({
  buildContributionDisplaySpecs: () => [
    { id: 1, personId: 7, category: "Brokerage", taxTreatment: "x" },
  ],
}));
vi.mock("@/lib/pure/contributions/limit-coverage", () => ({
  limitCoverage: () => ({ matters: false, limitFor: () => null }),
}));
vi.mock("@/lib/pure/engine", () => ({
  specOwners: () => new Map(),
  contributionGrowth: () => "none",
  firstYearLimitsStatus: () => "Single",
}));

import { projectionContributionSpecs } from "@/server/services/projection/projection-contributions";

type Payload = Parameters<typeof projectionContributionSpecs>[0];

const owned = { ownerPersonId: 7, taxType: "x" };
const payloadWith = (parentCategory?: string): Payload =>
  ({
    household: { people: [], activeJobs: [], jobSalaries: [] },
    accounts: {
      activeContribs: [{ id: 1, performanceAccountId: null, parentCategory }],
      perfAccountMap: new Map(),
      accountBreakdownByCategory: {
        Brokerage: [
          { ...owned, name: "Taxable pot", parentCategory: "Portfolio" },
          { ...owned, name: "Retirement pot", parentCategory: "Retirement" },
        ],
      },
      limits: {},
    },
    baseEngineInput: {
      individualAccounts: [],
      irsLimitCaps: { filingStatus: "single" },
      contributionSpecs: [],
    },
    // eslint-disable-next-line no-restricted-syntax -- a partial payload: only the fields this function reads
  }) as unknown as Payload;

const nameOf = (parentCategory?: string) =>
  projectionContributionSpecs(payloadWith(parentCategory), new Map())[0]!
    .accountDisplayName;

describe("projectionContributionSpecs parent match", () => {
  it("a row with no stored parent is named from the Retirement account", () => {
    expect(nameOf(undefined)).toBe("Retirement pot");
  });
  it("a Portfolio row is named from the Portfolio account", () => {
    expect(nameOf("Portfolio")).toBe("Taxable pot");
  });
});
