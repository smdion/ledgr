/**
 * The Projection's contributions table lists every active account of the
 * page's parent category: an account no contribution pays shows once, as a
 * whole account, beside the specs (a fictional household).
 */
import "../../../helpers/setup-mocks";
import { describe, it, expect, vi } from "vitest";
import {
  makeContribRow,
  makeJob,
  makeJobSalary,
} from "../../../fixtures/contribution-rows";

vi.mock("@/lib/pure/contributions/limit-coverage", () => ({
  limitCoverage: () => ({ matters: false, limitFor: () => null }),
}));
vi.mock("@/lib/pure/engine", () => ({
  specOwners: () => new Map(),
  contributionGrowth: () => "none",
  firstYearLimitsStatus: () => "Single",
}));

import { projectionContributions } from "@/server/services/projection/projection-contributions";
import { inMoneyParent } from "@/lib/config/in-money-parent";
import { specsShown } from "@/components/retirement-projection/table/parts-shown.model";

type Payload = Parameters<typeof projectionContributions>[0];

const perfAccount = (
  id: number,
  accountType: string,
  more: Partial<{
    parentCategory: string;
    isActive: boolean;
    ownerPersonId: number | null;
  }> = {},
) => ({
  id,
  accountType,
  subType: null,
  label: null,
  institution: "Fictional Bank",
  displayName: `Account ${id}`,
  accountLabel: `Account ${id}`,
  ownershipType: more.ownerPersonId === null ? "joint" : "individual",
  ownerPersonId: 1,
  parentCategory: "Retirement",
  isActive: true,
  displayOrder: 0,
  contributionScaling: "scales_with_salary",
  ...more,
});

const accounts = [
  perfAccount(10, "hsa"), // Retirement HSA, no contribution account
  perfAccount(11, "brokerage"), // retirement brokerage, $0 contribution
  perfAccount(12, "401k"), // Roth contributions, $0 Traditional part
  perfAccount(13, "ira", { isActive: false }),
  perfAccount(14, "brokerage", { parentCategory: "Portfolio" }),
  perfAccount(15, "hsa", { ownerPersonId: null }), // joint
];

const payload = {
  household: {
    people: [{ id: 1, name: "Avery" }],
    activeJobs: [makeJob()],
    jobSalaries: [makeJobSalary()],
  },
  accounts: {
    activeContribs: [
      makeContribRow({
        id: 1,
        accountType: "brokerage",
        performanceAccountId: 11,
        contributionMethod: "fixed_per_period",
        contributionValue: "0",
        taxTreatment: "after_tax",
      }),
      makeContribRow({
        id: 2,
        performanceAccountId: 12,
        contributionValue: "6",
        taxTreatment: "tax_free",
      }),
      makeContribRow({
        id: 3,
        performanceAccountId: 12,
        contributionValue: "0",
        taxTreatment: "pre_tax",
      }),
    ],
    perfAccountMap: new Map(accounts.map((a) => [a.id, a])),
    accountBreakdownByCategory: {},
    limits: {},
  },
  baseEngineInput: {
    individualAccounts: [],
    irsLimitCaps: { filingStatus: "single" },
    contributionSpecs: [],
  },
  // eslint-disable-next-line no-restricted-syntax -- a partial payload: only the fields these functions read
} as unknown as Payload;

const { contributionSpecs: specs, accountsWithoutContributions: listed } =
  projectionContributions(payload, new Map([[1, "Avery"]]));
const onRetirement = listed.filter(inMoneyParent("Retirement"));
const idsOf = (rows: { performanceAccountId: number }[]) =>
  rows.map((a) => a.performanceAccountId);

describe("accounts with no contributions on the Retirement table", () => {
  it("an HSA with no contribution account and a $0 brokerage each show once", () => {
    expect(onRetirement.find((a) => a.performanceAccountId === 10)).toEqual(
      expect.objectContaining({ category: "hsa", taxType: "hsa" }),
    );
    expect(onRetirement.find((a) => a.performanceAccountId === 11)).toEqual(
      expect.objectContaining({ category: "brokerage", taxType: "afterTax" }),
    );
    const ids = idsOf(onRetirement);
    expect(ids.filter((id) => id === 10)).toHaveLength(1);
    expect(ids.filter((id) => id === 11)).toHaveLength(1);
  });

  it("an account with Roth contributions shows no row for its $0 Traditional part", () => {
    expect(specs.map((s) => s.performanceAccountIds)).toEqual([[12]]);
    expect(idsOf(listed)).not.toContain(12);
  });

  it("an inactive account never shows", () => {
    expect(idsOf(listed)).not.toContain(13);
  });

  it("a Portfolio account never shows on the Retirement table", () => {
    expect(idsOf(listed)).toContain(14);
    expect(idsOf(onRetirement)).not.toContain(14);
  });

  it("a joint account shows only with no person chosen", () => {
    expect(idsOf(specsShown(onRetirement, "all"))).toEqual([10, 11, 15]);
    expect(idsOf(specsShown(onRetirement, 1))).toEqual([10, 11]);
  });
});
