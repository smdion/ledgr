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
import {
  ownerGroups,
  type OwnerWeights,
} from "./individual-accounts/owner-parts";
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
): OwnerWeights {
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
): OwnerWeights {
  if (ssIncomeByPerson) return byPerson(ssIncomeByPerson);
  return new Map(primaryPersonId == null ? [] : [[primaryPersonId, 1]]);
}

/** The year's excess with its RMD part reinvested under "reinvest" ("spend"
 *  leaves it spent): `rmdReinvested`, by its owners, and `rmdCredit` per part.
 *  Social Security's part waits for the year's charges (`reinvestYearSurplus`). */
export function reinvestRmdExcess(
  mode: "reinvest" | "spend",
  drawn: YearDrawn & { ownerRmd: { pins: Map<string, number> } | null },
  parts: ExcessParts,
  ledger: Pick<ProjectionLoopState, "indBalance" | "brokBasis">,
) {
  const excess = yearExcess(drawn);
  const amount = mode === "reinvest" ? excess.rmd : 0;
  const credited: PartCredit =
    amount > 0
      ? reinvestExcessByPart(
          amount,
          parts.indAccounts,
          ledger.indBalance,
          parts.indKey,
          ledger.brokBasis,
          rmdOwners(parts, drawn.ownerRmd?.pins),
        )
      : new Map();
  const rmdCredit: RmdCredit = new Map(
    [...credited].map(([key, credit]) => {
      const balance = ledger.indBalance.get(key) ?? 0;
      return [key, { credit, balance }];
    }),
  );
  return { ...excess, rmdReinvested: creditTotal(credited), rmdCredit };
}

/** Money credited to each part: part key → amount. */
type PartCredit = ReadonlyMap<string, number>;

/** Each part's RMD credit this year, and the part's balance once credited. */
type RmdCredit = ReadonlyMap<string, { credit: number; balance: number }>;

const creditTotal = (credit: PartCredit) =>
  roundToCents(sumBy([...credit.values()], (amount) => amount));

/** `reinvestExcessByPart`'s total: what was credited. */
export function reinvestExcess(
  ...args: Parameters<typeof reinvestExcessByPart>
): number {
  return creditTotal(reinvestExcessByPart(...args));
}

/**
 * `amount` of the year's excess credited to the Retirement-parented overflow accounts as new
 * basis (the RMD's part under "reinvest"; Social Security's once the year's charges are paid),
 * each owner's share in their parts (`ownerGroups`); returns what each part took. */
function reinvestExcessByPart(
  amount: number,
  partAccounts: IndividualAccountInput[],
  partBalance: Map<string, number>,
  partKey: IndKeyFn,
  partBasis: BrokerageBasis,
  owners: OwnerWeights,
): PartCredit {
  const excess = roundToCents(amount);
  const credit = new Map<string, number>();
  if (excess <= 0) return credit;
  const groups = ownerGroups(excessTargets(partAccounts), owners, excess);
  return followInflows(partAccounts, partKey, partBalance, partBasis, () => {
    for (const group of groups)
      for (const [k, share] of creditExcess(
        group.amount,
        group.parts,
        partBalance,
        partKey,
      ))
        credit.set(k, roundToCents((credit.get(k) ?? 0) + share));
    return credit;
  });
}

/** `excess`, its money credited (not its basis) to `target`'s parts in
 *  `partBalance`, by balance; returns each part's share. */
function creditExcess(
  excess: number,
  target: IndividualAccountInput[],
  partBalance: Map<string, number>,
  partKey: IndKeyFn,
): [string, number][] {
  if (excess <= 0) return [];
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
    return placeWhole(excess, raw).map((share, i) => {
      const k = partKey(target[i]!);
      partBalance.set(k, roundToCents((partBalance.get(k) ?? 0) + share));
      return [k, share];
    });
  }
  // $0: the fallback above, written on the first part's own
  // balance (a part can sit below $0 until clampIndividualBalances).
  const k = partKey(first);
  partBalance.set(k, roundToCents((partBalance.get(k) ?? 0) + excess));
  return [[k, excess]];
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

/** Up to `amount` of this year's RMD credit taken back, each part by its credit less what has
 *  left it since (the conversion's tax sale), and nothing flows in, at most what it holds;
 *  joint money is joint. The credit is not yet grown, so basis falls 1:1. Returns what was taken. */
export function takeBackCredit(
  amount: number,
  credit: RmdCredit,
  partBalance: Map<string, number>,
  partBasis: BrokerageBasis,
): number {
  const left = [...credit].map(([key, part]) => {
    const held = partBalance.get(key) ?? 0;
    const sold = Math.max(0, part.balance - held);
    const unsold = Math.min(part.credit - sold, held);
    return { key, left: roundToCents(Math.max(0, unsold)) };
  });
  const total = sumBy(left, (part) => part.left);
  const taken = roundToCents(Math.min(amount, total));
  if (taken <= 0) return 0;
  const shares = placeWhole(
    taken,
    left.map((part) => (taken * part.left) / total),
  );
  left.forEach(({ key }, i) => {
    const gave = shares[i]!;
    partBalance.set(key, roundToCents((partBalance.get(key) ?? 0) - gave));
    const basis = partBasis.get(key) ?? 0;
    partBasis.set(key, roundToCents(Math.max(0, basis - gave)));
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

/** Money under this many dollars counts as none left. */
const EMPTY_BELOW = 1;

/** The run's depletion record: the parts that have held money, the parts
 *  already recorded as emptied, and the record. */
type DepletionRun = {
  accountBalance: AccountBalances;
  partsHeld: Set<string>;
  depletionTracked: Set<string>;
  accountDepletions: ProjectionResult["accountDepletions"];
};

/**
 * Records the first year each part that has held money is under $1: a conversion in whole
 * dollars leaves cents of the brokerage that paid its tax. A part that never held money is never
 * emptied. Mutates `run` in place.
 */
export function trackDepletions(
  run: DepletionRun,
  year: number,
  age: number,
): void {
  noteHeldParts(run.accountBalance, run.partsHeld);
  for (const part of categoryParts(run.accountBalance)) {
    if (part.balance >= EMPTY_BELOW || !run.partsHeld.has(part.key)) continue;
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
  if (rawEndBalance >= EMPTY_BELOW) return false;
  for (const ia of indAccounts) indBalance.set(indKey(ia), 0);
  return true;
}
