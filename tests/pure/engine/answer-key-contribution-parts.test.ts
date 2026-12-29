/**
 * Answer key, ENG-11: a working year's contribution spread to the account
 * parts it pays. Worked by hand, never read from `src/`. Invented household
 * only.
 *
 * The rules, and where they come from:
 * - An account held in parts is handled per part, each with its own owner
 *   (DESIGN § Accounts, parts and owners; owner rule: accounts held in parts are
 *   handled per part).
 * - A contribution pays its own account's part of its tax type: its owner's
 *   part when the account is held in owner parts. A joint contribution on
 *   such an account is spread over each owner's part of its tax type by
 *   their balances. When those are $0, it goes by each owner's other parts
 *   of that account; when those are $0 too, equally. Each share is placed
 *   to the cent, and the parts take exactly the amount. A cent left over or
 *   short moves one at a time from the largest share down, the earlier part
 *   on a tie (CALCULATIONS ENG-11).
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { distributeContributions } from "@/lib/pure/engine/individual-accounts/contributions";
import { buildSpecToAccountMapping } from "@/lib/pure/engine/individual-accounts/spec-accounts";
import { noOverflow } from "@/lib/pure/engine/overflow-by-parent";
import { accountIdKeyOf } from "@/lib/pure/accounts/account-part";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import {
  makeAccumulationSlot,
  makeContributionSpec,
  makeIndividualAccount,
} from "../fixtures/engine-fixtures";

/** One IRA (performance account 9), Retirement money. */
const iraPart = (
  taxType: IndividualAccountInput["taxType"],
  ownerPersonId: number,
  balance: number,
) =>
  makeIndividualAccount({
    name: "Shared IRA",
    category: "ira",
    taxType,
    performanceAccountId: 9,
    ownerPersonId,
    parentCategory: "Retirement",
    startingBalance: balance,
  });

/** One brokerage (performance account 7), Portfolio money. */
const brokeragePart = (ownerPersonId: number, balance: number) =>
  makeIndividualAccount({
    name: "Shared brokerage",
    category: "brokerage",
    taxType: "afterTax",
    performanceAccountId: 7,
    ownerPersonId,
    parentCategory: "Portfolio",
    startingBalance: balance,
  });

/** A Traditional IRA contribution of `amount` for the year. */
const iraSpec = (amount: number, owner: Partial<ContributionSpec>) =>
  makeContributionSpec({
    contributionAccountId: 1,
    account: { kind: "performance", performanceAccountId: 9 },
    category: "ira",
    name: "IRA",
    method: "fixed_monthly",
    value: amount / 12,
    baseAnnual: amount,
    taxTreatment: "pre_tax",
    parentCategory: "Retirement",
    ...owner,
  });

/** A joint brokerage contribution of `amount` for the year. */
const brokerageSpec = (amount: number) =>
  makeContributionSpec({
    contributionAccountId: 2,
    account: { kind: "performance", performanceAccountId: 7 },
    category: "brokerage",
    name: "Brokerage",
    method: "fixed_monthly",
    value: amount / 12,
    baseAnnual: amount,
    taxTreatment: "after_tax",
    parentCategory: "Portfolio",
    personId: null,
    ownership: "joint",
  });

/** One whole year: `spec` pays `amount` from its slot; each part's money in. `roth`: the slot's
 *  Roth money. `idle`: contributions of $0 beside it. */
function spread(
  spec: ContributionSpec,
  amount: number,
  parts: IndividualAccountInput[],
  { roth = 0, idle = [] }: { roth?: number; idle?: ContributionSpec[] } = {},
) {
  const specs = [spec, ...idle];
  const { specToAccount, accountsWithSpecs } = buildSpecToAccountMapping(
    specs,
    parts,
    accountIdKeyOf,
  );
  const slot =
    spec.category === "ira"
      ? makeAccumulationSlot("ira", {
          employeeContrib: amount,
          traditionalContrib: amount - roth,
          rothContrib: roth,
        })
      : makeAccumulationSlot("brokerage", { employeeContrib: amount });
  const { indContributions } = distributeContributions({
    slots: [slot],
    contributionSpecs: specs,
    cappedAmounts: [amount, ...idle.map(() => 0)],
    matchBySpec: specs.map(() => 0),
    indAccounts: parts,
    indKey: accountIdKeyOf,
    indBalance: new Map(
      parts.map((p) => [accountIdKeyOf(p), p.startingBalance ?? NaN]),
    ),
    indParentCat: new Map(
      parts.map((p) => [accountIdKeyOf(p), p.parentCategory!]),
    ),
    specToAccount,
    accountsWithSpecs,
    specCuts: specs.map(() => 0),
    proRate: 1,
    useRealContributions: false,
    overflow: noOverflow(),
    rampAmount: 0,
  });
  return parts.map((p) => indContributions.get(accountIdKeyOf(p)) ?? 0);
}

describe("answer key: contributions spread per part (ENG-11)", () => {
  // Person 1 saves 7,000 to Roth, and the year's Roth split is set to half. The other 3,500
  // is still person 1's: person 2 puts in $0, so none of it is theirs.
  it("engine/ENG11-idle [ENG-11] a contribution of $0 takes none of another person's money", () => {
    const [ownRoth, ownTraditional, others] = spread(
      iraSpec(7_000, { personId: 1, taxTreatment: "tax_free" }),
      7_000,
      [
        iraPart("taxFree", 1, 10_000),
        iraPart("preTax", 1, 10_000),
        iraPart("preTax", 2, 10_000),
      ],
      {
        roth: 3_500,
        idle: [iraSpec(0, { personId: 2, contributionAccountId: 3 })],
      },
    );
    cents(
      { ownRoth: ownRoth!, ownTraditional: ownTraditional!, others: others! },
      { ownRoth: 3_500, ownTraditional: 3_500, others: 0 },
    );
  });

  // Person 2's own 7,000 on an IRA held as A's 50,000 and B's 10,000: it
  // pays B's part only, whatever the balances.
  it("engine/ENG11-own [ENG-11] an owner's contribution pays only that owner's part", () => {
    const [a, b] = spread(iraSpec(7_000, { personId: 2 }), 7_000, [
      iraPart("preTax", 1, 50_000),
      iraPart("preTax", 2, 10_000),
    ]);
    cents({ a: a!, b: b! }, { a: 0, b: 7_000 });
  });

  // A joint 8,000 on a brokerage held as A's 30,000 and B's 10,000: by
  // balance, 30/40 and 10/40, so 6,000 and 2,000.
  it("engine/ENG11-balance [ENG-11] a joint contribution is spread over the owner parts by balance", () => {
    const [a, b] = spread(brokerageSpec(8_000), 8_000, [
      brokeragePart(1, 30_000),
      brokeragePart(2, 10_000),
    ]);
    cents({ a: a!, b: b! }, { a: 6_000, b: 2_000 });
  });

  // A joint Traditional 4,000 on an IRA whose Traditional parts are $0.
  // Each owner's other part is their Roth part, 3,000 and 1,000: 3/4 and
  // 1/4, so 3,000 and 1,000. The Roth parts take nothing.
  it("engine/ENG11-other [ENG-11] owner parts at $0 split by each owner's other parts of the account", () => {
    const [a, b, aRoth, bRoth] = spread(
      iraSpec(4_000, { personId: null, ownership: "joint" }),
      4_000,
      [
        iraPart("preTax", 1, 0),
        iraPart("preTax", 2, 0),
        iraPart("taxFree", 1, 3_000),
        iraPart("taxFree", 2, 1_000),
      ],
    );
    cents(
      { a: a!, b: b!, aRoth: aRoth!, bRoth: bRoth! },
      { a: 3_000, b: 1_000, aRoth: 0, bRoth: 0 },
    );
  });

  // A joint 5,000 on a brokerage of two $0 parts with no other parts:
  // equally, 2,500 each.
  it("engine/ENG11-equal [ENG-11] owner parts with nothing to weigh split equally", () => {
    const [a, b] = spread(brokerageSpec(5_000), 5_000, [
      brokeragePart(1, 0),
      brokeragePart(2, 0),
    ]);
    cents({ a: a!, b: b! }, { a: 2_500, b: 2_500 });
  });

  // A joint 100 on parts of 10,000 and 20,000: 33.333… and 66.666…, placed
  // to the cent as 33.33 and 66.67, which take exactly the 100.
  it("engine/ENG11-cents [ENG-11] each share is placed to the cent and the parts take exactly the amount", () => {
    const [a, b] = spread(brokerageSpec(100), 100, [
      brokeragePart(1, 10_000),
      brokeragePart(2, 20_000),
    ]);
    cents({ a: a!, b: b!, total: a! + b! }, { a: 33.33, b: 66.67, total: 100 });
  });

  // A joint 100 on three equal parts of 10,000: 33.333… each, so 33.33
  // each is 99.99. The cent left over goes to the earlier of the tied
  // shares, the first part: 33.34, 33.33, 33.33.
  it("engine/ENG11-cent-left [ENG-11] a cent left over goes to the largest share, the earlier part on a tie", () => {
    const [a, b, c] = spread(brokerageSpec(100), 100, [
      brokeragePart(1, 10_000),
      brokeragePart(2, 10_000),
      brokeragePart(3, 10_000),
    ]);
    cents({ a: a!, b: b!, c: c! }, { a: 33.34, b: 33.33, c: 33.33 });
  });

  // A joint 100 on parts of 10,000, 10,000 and 40,000: 16.666…, 16.666…
  // and 66.666…, placed as 16.67, 16.67 and 66.67, 100.01 in all. The cent
  // short comes off the largest share: 16.67, 16.67, 66.66.
  it("engine/ENG11-cent-short [ENG-11] a cent short comes off the largest share", () => {
    const [a, b, c] = spread(brokerageSpec(100), 100, [
      brokeragePart(1, 10_000),
      brokeragePart(2, 10_000),
      brokeragePart(3, 40_000),
    ]);
    cents({ a: a!, b: b!, c: c! }, { a: 16.67, b: 16.67, c: 66.66 });
  });
});
