/**
 * Decumulation's balance steps: the year's excess reinvested on the accounts, depletions tracked,
 * and rounding dust zeroed once the portfolio is depleted.
 */
import type { AccountCategory } from "../../config/account-types";
import type {
  TaxBuckets,
  AccountBalances,
  IndividualAccountInput,
} from "../accounts/account-balances.types";
import type { ProjectionResult } from "./types/projection-result";
import type {
  ProjectionContext,
  ProjectionLoopState,
} from "./projection-year-handlers/types";
import { roundToCents, sumBy } from "../../utils/math";
import {
  getAllCategories,
  isRetirementMoney,
  overflowTargetCategory,
} from "../../config/account-types";
import type { IndKeyFn } from "@/lib/pure/accounts/account-part";
import { inflowShares } from "./individual-accounts/part-weights";
import { placeWhole } from "@/lib/pure/accounts/place-whole";
import { followInflows, type BrokerageBasis } from "./brokerage-basis";
import { debitByBalance } from "./individual-accounts/debit-by-balance";
import { surplusCreditFor } from "./draw-cost";
import { rmdOwnerOf } from "./rmd-enforcement";

// ---------------------------------------------------------------------------
// The year's excess: what is left past spending and the draw's whole cost
// ---------------------------------------------------------------------------

/** A year's draw against its need: `cost.netCost` is the draw's whole cost
 *  less Social Security's surplus credited against `cost.taxCost`
 *  (`stackedDrawCost`). */
export type YearDrawn = {
  rmdAdded: number;
  totalWithdrawal: number;
  afterTaxNeed: number;
  ssSurplus: number;
  cost: { netCost: number; taxCost: number };
};

/** What a year has left past its need and the draw's whole cost, by source:
 *  `rmd`, the draw past them, at most what the RMD added; `socialSecurity`,
 *  Social Security's surplus past the tax it pays. */
export function yearExcess(drawn: YearDrawn) {
  const { rmdAdded, totalWithdrawal, afterTaxNeed, cost } = drawn;
  const overDraw = totalWithdrawal - afterTaxNeed - cost.netCost;
  const credit = surplusCreditFor(drawn.ssSurplus, cost.taxCost);
  return {
    rmd: roundToCents(Math.min(rmdAdded, Math.max(0, overDraw))),
    socialSecurity: roundToCents(Math.max(0, drawn.ssSurplus - credit)),
  };
}

/** Whose money a year's excess is: person id → weight (each owner's RMD
 *  drawn, or each person's Social Security). Empty: no owner is known. */
export type ExcessOwners = ReadonlyMap<number, number>;

/** The parts the excess lands in, and the person an ownerless RMD is owed by. */
type ExcessParts = Pick<
  ProjectionContext,
  "indAccounts" | "indKey" | "primaryPersonId"
>;

/** Each person's total of `amounts`. */
const byPerson = (amounts: { personId: number; amount: number }[]) =>
  new Map(
    [...new Set(amounts.map((a) => a.personId))].map((personId) => [
      personId,
      sumBy(
        amounts.filter((a) => a.personId === personId),
        (a) => a.amount,
      ),
    ]),
  );

/** Each owner's RMD drawn from their own parts (the owner path's pins). */
function rmdOwners(
  parts: ExcessParts,
  pins: ReadonlyMap<string, number> | undefined,
): ExcessOwners {
  return byPerson(
    parts.indAccounts.flatMap((ia) => {
      const amount = pins?.get(parts.indKey(ia));
      const personId = rmdOwnerOf(ia, parts.primaryPersonId);
      return amount && personId != null ? [{ personId, amount }] : [];
    }),
  );
}

/** Each person's Social Security this year; a benefit entered for the
 *  household, with no person entries, is the primary person's. */
export function socialSecurityOwners(
  ssIncomeByPerson: { personId: number; amount: number }[] | undefined,
  primaryPersonId: number | null,
): ExcessOwners {
  if (ssIncomeByPerson) return byPerson(ssIncomeByPerson);
  return new Map(primaryPersonId == null ? [] : [[primaryPersonId, 1]]);
}

/** The year's excess with its RMD part reinvested under "reinvest" ("spend"
 *  leaves it spent): `rmdReinvested`, by `rmdOwners`. Social Security's part
 *  waits for the year's charges (`reinvestYearSurplus`). */
export function reinvestRmdExcess(
  mode: "reinvest" | "spend",
  drawn: YearDrawn & { ownerRmd: { pins: Map<string, number> } | null },
  parts: ExcessParts,
  ledger: Pick<ProjectionLoopState, "indBalance" | "brokBasis">,
) {
  const excess = yearExcess(drawn);
  const amount = mode === "reinvest" ? excess.rmd : 0;
  const owners = rmdOwners(parts, drawn.ownerRmd?.pins);
  const rmdReinvested = reinvestExcess(
    amount,
    parts.indAccounts,
    ledger.indBalance,
    parts.indKey,
    ledger.brokBasis,
    owners,
  );
  return { ...excess, rmdReinvested, rmdOwners: owners };
}

/**
 * `amount` of the year's excess credited to the Retirement-parented overflow accounts as new
 * basis (the RMD's part under "reinvest"; Social Security's once the year's charges are paid),
 * each owner's share in their parts (`ownerGroups`); returns what was credited. */
export function reinvestExcess(
  amount: number,
  partAccounts: IndividualAccountInput[],
  partBalance: Map<string, number>,
  partKey: IndKeyFn,
  partBasis: BrokerageBasis,
  owners: ExcessOwners,
): number {
  const excess = roundToCents(amount);
  if (excess <= 0) return 0;
  const groups = ownerGroups(excessTargets(partAccounts), owners, excess);
  return followInflows(partAccounts, partKey, partBalance, partBasis, () => {
    for (const group of groups)
      creditExcess(group.amount, group.parts, partBalance, partKey);
    return excess;
  });
}

type ExcessGroup = { parts: IndividualAccountInput[]; amount: number };

/** Where each owner's share of `amount` lands in `target`: their own parts,
 *  else the joint parts, else all of `target`; shares landing together are
 *  one group. With no owner, all of `target` takes it. */
function ownerGroups(
  target: IndividualAccountInput[],
  owners: ExcessOwners,
  amount: number,
): ExcessGroup[] {
  const people = [...owners].filter(([, weight]) => weight > 0);
  if (people.length === 0) return [{ parts: target, amount }];
  const total = sumBy(people, ([, weight]) => weight);
  const shares = placeWhole(
    amount,
    people.map(([, weight]) => (amount * weight) / total),
  );
  const landing = (personId: number) => {
    const own = target.filter((ia) => ia.ownerPersonId === personId);
    if (own.length > 0) return { key: `own ${personId}`, parts: own };
    const joint = target.filter((ia) => ia.ownerPersonId === undefined);
    if (joint.length > 0) return { key: "joint", parts: joint };
    return { key: "all", parts: target };
  };
  const groups = new Map<string, ExcessGroup>();
  people.forEach(([personId], i) => {
    const { key, parts } = landing(personId);
    const group = groups.get(key);
    if (group) group.amount = roundToCents(group.amount + shares[i]!);
    else groups.set(key, { parts, amount: shares[i]! });
  });
  return [...groups.values()];
}

/** `excess`, its money credited (not its basis) to `target`'s parts in
 *  `partBalance`, by balance. */
function creditExcess(
  excess: number,
  target: IndividualAccountInput[],
  partBalance: Map<string, number>,
  partKey: IndKeyFn,
): void {
  if (excess <= 0) return;
  const first = target[0]!;
  const balanceOf = (ia: IndividualAccountInput) =>
    Math.max(0, partBalance.get(partKey(ia)) ?? 0);
  // inflowShares decides any group holding money; its fallback, the
  // first part taking it all, is the $0 branch below.
  const targetTotal = target.reduce((s, ia) => s + balanceOf(ia), 0);
  const shares = inflowShares(target.map(balanceOf), () =>
    target.map((_, i) => (i === 0 ? 1 : 0)),
  );
  if (targetTotal > 0) {
    // Each share on the part's own balance, as the $0 branch.
    const raw = shares.map((s) => excess * s);
    placeWhole(excess, raw).forEach((share, i) => {
      const k = partKey(target[i]!);
      partBalance.set(k, roundToCents((partBalance.get(k) ?? 0) + share));
    });
  } else {
    // $0: the fallback above, written on the first part's own
    // balance (a part can sit below $0 until clampIndividualBalances).
    const k = partKey(first);
    partBalance.set(k, roundToCents((partBalance.get(k) ?? 0) + excess));
  }
}

/** The parts the year's excess lands in: the chosen account, else every
 *  Retirement brokerage by balance; the opening state always holds one.
 *  Never a Portfolio account. */
function excessTargets(partAccounts: IndividualAccountInput[]) {
  const category = overflowTargetCategory();
  const retirementAccounts = partAccounts.filter(
    (ia) => ia.category === category && isRetirementMoney(ia.parentCategory),
  );
  const chosen = retirementAccounts.filter((ia) => ia.rmdExcessTarget);
  const target = chosen.length > 0 ? chosen : retirementAccounts;
  if (target.length === 0)
    throw new Error("reinvestExcess: no Retirement brokerage part");
  return target;
}

/** Up to `amount` of the year's credited excess taken back out of the parts it landed in
 *  (the credit's `owners`), each group by balance, any rest from every target part; at most
 *  what they hold. The caller asks only for this year's credit, not yet grown: basis falls 1:1. */
export function takeBackExcess(
  amount: number,
  partAccounts: IndividualAccountInput[],
  partBalance: Map<string, number>,
  partKey: IndKeyFn,
  partBasis: BrokerageBasis,
  owners: ExcessOwners,
): number {
  if (amount <= 0) return 0;
  const target = excessTargets(partAccounts);
  const before = target.map((ia) => partBalance.get(partKey(ia)) ?? 0);
  const held = before.reduce((s, b) => s + Math.max(0, b), 0);
  const taken = roundToCents(Math.min(amount, held));
  if (taken <= 0) return 0;
  const ledger = { balances: partBalance, keyOf: partKey };
  const holds = (parts: IndividualAccountInput[]) =>
    sumBy(parts, (ia) => Math.max(0, partBalance.get(partKey(ia)) ?? 0));
  let rest = taken;
  for (const group of ownerGroups(target, owners, taken)) {
    const take = roundToCents(Math.min(group.amount, holds(group.parts)));
    debitByBalance(ledger, group.parts, take);
    rest = roundToCents(rest - take);
  }
  debitByBalance(ledger, target, rest);
  // 1:1 misses the exact basis by far less than the parts' basis ratio would.
  target.forEach((ia, i) => {
    const k = partKey(ia);
    const gave = Math.max(0, before[i]! - (partBalance.get(k) ?? 0));
    const basis = partBasis.get(k) ?? 0;
    partBasis.set(k, roundToCents(Math.max(0, basis - gave)));
  });
  return taken;
}

// ---------------------------------------------------------------------------
// Depletion Tracking
// ---------------------------------------------------------------------------

type CategoryPart = {
  key: string;
  category: AccountCategory;
  subType?: "traditional" | "roth";
  balance: number;
};

/** Each category's part keys: the whole category's, and its two sides'. */
type PartKeys = {
  category: AccountCategory;
  traditional: string;
  roth: string;
};

let partKeysCache: readonly PartKeys[] | undefined;

/** The part keys, built once from the fixed category config: every settled point reads them. */
function partKeys(): readonly PartKeys[] {
  return (partKeysCache ??= getAllCategories().map((category) => ({
    category,
    traditional: `${category}_trad`,
    roth: `${category}_roth`,
  })));
}

/** Visits each category's parts as depletion reads them: a Roth/Traditional
 *  category's two sides, any other category whole. Builds nothing per call. */
function forEachPart(
  accountBalance: AccountBalances,
  visit: (
    key: string,
    category: AccountCategory,
    subType: CategoryPart["subType"],
    balance: number,
  ) => void,
): void {
  for (const { category, traditional, roth } of partKeys()) {
    const balance = accountBalance[category];
    if (balance.structure !== "roth_traditional") {
      visit(category, category, undefined, balance.balance);
      continue;
    }
    visit(traditional, category, "traditional", balance.traditional);
    visit(roth, category, "roth", balance.roth);
  }
}

function categoryParts(accountBalance: AccountBalances): CategoryPart[] {
  const parts: CategoryPart[] = [];
  forEachPart(accountBalance, (key, category, subType, balance) =>
    parts.push({ key, category, ...(subType && { subType }), balance }),
  );
  return parts;
}

/** Adds to `partsHeld` each category part holding money now. */
export function noteHeldParts(
  accountBalance: AccountBalances,
  partsHeld: Set<string>,
): void {
  forEachPart(accountBalance, (key, _category, _subType, balance) => {
    if (balance > 0) partsHeld.add(key);
  });
}

/** The run's depletion record: the parts that have held money, the parts
 *  already recorded as emptied, and the record. */
type DepletionRun = {
  accountBalance: AccountBalances;
  partsHeld: Set<string>;
  depletionTracked: Set<string>;
  accountDepletions: ProjectionResult["accountDepletions"];
};

/**
 * Records the first year each part that has held money is at or below $0;
 * a part that never held money is never emptied. Mutates `run` in place.
 */
export function trackDepletions(
  run: DepletionRun,
  year: number,
  age: number,
): void {
  noteHeldParts(run.accountBalance, run.partsHeld);
  for (const part of categoryParts(run.accountBalance)) {
    if (part.balance > 0 || !run.partsHeld.has(part.key)) continue;
    if (run.depletionTracked.has(part.key)) continue;
    run.depletionTracked.add(part.key);
    run.accountDepletions.push({
      category: part.category,
      subType: part.subType,
      depletionYear: year,
      depletionAge: age,
    });
  }
}

// ---------------------------------------------------------------------------
// Dust Cleanup
// ---------------------------------------------------------------------------

/**
 * Zero every account part when the total portfolio is effectively depleted
 * (< $1); the settled point after it gives the categories and buckets.
 * Returns true if dust was cleaned.
 */
export function cleanupDust(
  balances: TaxBuckets,
  indAccounts: IndividualAccountInput[],
  indKey: IndKeyFn,
  indBalance: Map<string, number>,
): boolean {
  const rawEndBalance =
    balances.preTax + balances.taxFree + balances.hsa + balances.afterTax;
  if (rawEndBalance >= 1) return false;
  for (const ia of indAccounts) indBalance.set(indKey(ia), 0);
  return true;
}
