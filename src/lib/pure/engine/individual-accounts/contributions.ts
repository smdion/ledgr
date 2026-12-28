/** A working year's contributions, employer match, overflow and ramp,
 *  spread from the year's slots to the individual accounts. */
import type { ContributionSpec } from "../types/contribution-spec";
import type { AccumulationSlot } from "../types/routing";
import type { IndividualAccountInput } from "../../accounts/account-balances.types";
import { roundToCents, sumBy } from "../../../utils/math";
import {
  getAccountTypeConfig,
  isOverflowTarget,
  isRetirementMoney,
} from "../../../config/account-types";
import {
  TAX_TREATMENT_TO_TAX_TYPE,
  taxTypeOnSide,
} from "../../../config/tax-treatment-buckets";
import type { IndKeyFn } from "@/lib/pure/accounts/account-part";
import { rampBrokerages } from "@/lib/pure/accounts/brokerage-ramp";
import { specKeyOf } from "./ledger";
import { creditAccountsPart } from "./other-tax-part";
import { creditWhole, equalShares, inflowShares } from "./part-weights";
import { placeWhole } from "@/lib/pure/accounts/place-whole";
import { creditSpecParts, type SpecParts } from "./spec-accounts";
import {
  unclaimedMoney,
  unclaimedRest,
  unclaimedSlot,
} from "./own-part-credits";
import { creditOverflow } from "./overflow-credits";
import { overflowTotal, trimOverflow } from "../overflow-by-parent";
import { heldThisPart, setsItsDollars } from "../contribution-projection";
import type { OverflowByParent } from "../overflow-by-parent";

interface DistributeContributionsInput {
  slots: AccumulationSlot[];
  contributionSpecs: ContributionSpec[];
  /** Each spec's full-year money as its IRS caps keep it, in spec order (capSpecs). */
  cappedAmounts: readonly number[];
  /** Each spec's employer match for the year, in spec order (yearContributionTarget). */
  matchBySpec: readonly number[];
  indAccounts: IndividualAccountInput[];
  indKey: IndKeyFn;
  indBalance: Map<string, number>;
  indParentCat: Map<string, string>;
  specToAccount: Map<string, SpecParts>;
  accountsWithSpecs: Set<string>;
  /** Each spec's part-year cut, in spec order (partYearCut; 0 in a whole year). */
  specCuts: readonly number[];
  proRate: number;
  useRealContributions: boolean;
  overflow: OverflowByParent;
  rampAmount: number;
}

interface DistributeContributionsResult {
  indContributions: Map<string, number>;
  indMatch: Map<string, number>;
  indIntentional: Map<string, number>;
  indOverflow: Map<string, number>;
  indRamp: Map<string, number>;
}

/**
 * Distribute slot-level contributions to individual accounts using spec weights.
 * Also handles employer match, overflow, intentional tracking, and ramp distribution.
 * Mutates `indBalance` in place.
 */
export function distributeContributions(
  input: DistributeContributionsInput,
): DistributeContributionsResult {
  const {
    slots,
    contributionSpecs,
    indAccounts,
    indKey,
    indBalance,
    specToAccount,
    accountsWithSpecs,
    specCuts,
    proRate,
    rampAmount,
  } = input;
  const perSpec = [input.cappedAmounts, input.matchBySpec, specCuts];
  if (perSpec.some((list) => list.length !== contributionSpecs.length))
    throw new Error(
      "cappedAmounts, matchBySpec and specCuts must be one per spec",
    );
  // The year's overflow rides in its slot: the parts take no more than it holds.
  const overflow = trimOverflow(
    input.overflow,
    sumBy(slots, (s) => (isOverflowTarget(s.category) ? s.employeeContrib : 0)),
  );
  const overflowToBrokerage = overflowTotal(overflow);
  const ledger = { ...input, overflow, overflowToBrokerage };

  const indContributions = new Map<string, number>();
  const indMatch = new Map<string, number>();
  const indIntentional = new Map<string, number>();
  const indOverflow = new Map<string, number>();
  const indRamp = new Map<string, number>();

  // --- Step 1: Each spec's capped money for the year (capSpecs), less year 0's cut ---
  const specRaw = new Map<string, number>();
  const specMatch = new Map<string, number>();
  const specAccount = new Map<string, SpecParts>();
  for (const [i, spec] of contributionSpecs.entries()) {
    const sk = specKeyOf(spec);
    const accountName = specToAccount.get(sk);
    if (!accountName) continue;
    specMatch.set(sk, input.matchBySpec[i]!);
    // Year 0 from the paycheck: the slot's own basis, each spec's money left.
    const projected = heldThisPart(
      input.useRealContributions ? spec.baseAnnual : input.cappedAmounts[i]!,
      proRate,
      specCuts[i]!,
    );
    specRaw.set(sk, projected);
    specAccount.set(sk, accountName);
  }

  // --- Step 2: Distribute slot totals to individual accounts using spec weights ---
  // Specs that set their money first (capped at the slot), the rest by scaling specs' weights, else unclaimedRest.
  for (const slot of slots) {
    const bs = getAccountTypeConfig(slot.category).balanceStructure;
    // A spec of $0 (employer money alone) takes none of what others put in.
    const catSpecs = contributionSpecs.filter(
      (s) =>
        s.category === slot.category && (specRaw.get(specKeyOf(s)) ?? 0) > 0,
    );

    const distributeSpecs = (allSpecs: typeof catSpecs, slotAmount: number) => {
      // Portfolio-parented specs get their own amount first: the retirement
      // rate ceiling never scales them, so a scaled-down slot comes out of
      // the retirement specs only.
      let remaining = slotAmount;
      for (const sp of allSpecs) {
        if (isRetirementMoney(sp.parentCategory)) continue;
        const sk = specKeyOf(sp);
        const parts = specAccount.get(sk);
        if (!parts) continue;
        const portion = roundToCents(Math.min(specRaw.get(sk) ?? 0, remaining));
        if (portion <= 0) continue;
        creditSpecParts(input, parts, portion, [indContributions, indBalance]);
        remaining -= portion;
      }
      const specs = allSpecs.filter((sp) =>
        isRetirementMoney(sp.parentCategory),
      );
      const fixedSpecs = specs.filter(setsItsDollars);
      const scalingSpecs = specs.filter((s) => !setsItsDollars(s));

      for (const sp of fixedSpecs) {
        const sk = specKeyOf(sp);
        const parts = specAccount.get(sk);
        if (!parts) continue;
        const rawAmount = specRaw.get(sk) ?? 0;
        const portion = roundToCents(Math.min(rawAmount, remaining));
        if (portion <= 0) continue;
        creditSpecParts(input, parts, portion, [indContributions, indBalance]);
        remaining -= portion;
      }

      if (scalingSpecs.length === 0)
        unclaimedRest(ledger, slot, allSpecs, remaining, indContributions);
      else if (remaining > 0) {
        // Each holds money above $0 (catSpecs), so it has an account and the total isn't 0.
        const paid = scalingSpecs.map(specKeyOf);
        const rawTotal = sumBy(paid, (sk) => specRaw.get(sk)!);
        const raw = paid.map((sk) => remaining * (specRaw.get(sk)! / rawTotal));
        placeWhole(roundToCents(sumBy(raw, (r) => r)), raw).forEach(
          (portion, i) =>
            creditSpecParts(input, specAccount.get(paid[i]!)!, portion, [
              indContributions,
              indBalance,
            ]),
        );
      }
    };

    if (catSpecs.length === 0) unclaimedSlot(ledger, slot, indContributions);
    else if (bs === "roth_traditional") {
      for (const [taxTreatment, slotAmount] of [
        ["pre_tax", slot.traditionalContrib],
        ["tax_free", slot.rothContrib],
      ] as const) {
        const typeSpecs = catSpecs.filter(
          (s) => s.taxTreatment === taxTreatment,
        );
        if (typeSpecs.length > 0) distributeSpecs(typeSpecs, slotAmount);
        else
          creditAccountsPart(
            input,
            specAccount,
            catSpecs,
            specRaw,
            TAX_TREATMENT_TO_TAX_TYPE[taxTreatment],
            slotAmount,
            indContributions,
          );
      }
    } else {
      // The overflow target's slot also carries the overflow Step 4 routes: the specs take the rest.
      distributeSpecs(
        catSpecs,
        isOverflowTarget(slot.category)
          ? roundToCents(slot.employeeContrib - overflowToBrokerage)
          : slot.employeeContrib,
      );
    }
  }

  // --- Step 3: Each spec's employer match to its own account, on the pre-tax side ---
  for (const slot of slots) {
    const matched = contributionSpecs.filter(
      (s) =>
        s.category === slot.category && (specMatch.get(specKeyOf(s)) ?? 0) > 0,
    );
    const earned = sumBy(matched, (s) => specMatch.get(specKeyOf(s))!);
    // Both to the cent, as the slot's match is: a rounding is nobody's money.
    const unclaimed = Math.max(
      0,
      roundToCents(slot.employerMatch - roundToCents(earned)),
    );
    const taxType = taxTypeOnSide(slot.category, "traditional");
    creditAccountsPart(
      input,
      specAccount,
      matched,
      specMatch,
      taxType,
      roundToCents(slot.employerMatch - unclaimed),
      indMatch,
    );
    unclaimedMoney(ledger, slot.category, taxType, unclaimed, indMatch);
  }

  // --- Step 4: Distribute overflow to brokerage accounts by allocationPriority ---
  creditOverflow(ledger, indContributions, indOverflow);

  // --- Step 5: Track intentional contributions for source breakdown ---
  for (const spec of contributionSpecs) {
    if (!isOverflowTarget(spec.category)) continue;
    const sk = specKeyOf(spec);
    const accountName = specAccount.get(sk);
    if (!accountName) continue;
    creditSpecParts(input, accountName, specRaw.get(sk)!, [indIntentional]);
  }

  // --- Step 6: Distribute ramp to brokerage accounts ---
  if (rampAmount > 0) {
    // The ramp is Portfolio saving: the Portfolio brokerages, then those with specs of their own.
    const group = rampBrokerages(indAccounts);
    const groupWithSpecs = group.filter((ia) =>
      accountsWithSpecs.has(indKey(ia)),
    );
    const brokAccounts = groupWithSpecs.length > 0 ? groupWithSpecs : group;
    const shares = inflowShares(
      brokAccounts.map((ia) => indBalance.get(indKey(ia)) ?? 0),
      equalShares(brokAccounts.length),
    );
    const raw = shares.map((s) => rampAmount * s);
    creditWhole(brokAccounts.map(indKey), rampAmount, raw, [
      indContributions,
      indBalance,
      indRamp,
    ]);
  }

  return { indContributions, indMatch, indIntentional, indOverflow, indRamp };
}
