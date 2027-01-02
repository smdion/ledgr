/** The decumulation row's view model: what its cells and tooltips show,
 *  computed from the engine's year with the page's formatters. */
import type { AccountCategory } from "@/lib/config/account-types";
import {
  ACCOUNT_TYPE_CONFIG,
  getAccountTypeConfig,
  getAllCategories,
  isTaxableCategory,
  isTaxedAsGains,
  isTaxFreeBucket,
} from "@/lib/config/account-types";
import type {
  DecumulationSlot,
  EngineDecumulationYear,
} from "@/lib/pure/engine/types";
import type { IndividualAccountYearBalance } from "@/lib/pure/accounts/account-balances.types";
import {
  STATUS_COLORS,
  accountTextColor,
  taxTypeTextColor,
} from "@/lib/utils/colors";
import { taxTypeLabel } from "@/lib/config/display-labels";
import type { ProjectionState } from "../projection-table-types";
import type { TooltipLineItem } from "../types";
import { rowsShown, shownTotal, type ShownPart } from "./parts-shown.model";
import { catDisplayLabel } from "../projection-display";
import {
  lumpSumTotal,
  lumpSumsForBucket,
  lumpSumsForCategory,
} from "./lump-sums";
import { itemTaxType } from "./projection-columns";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { MEDICARE_SURCHARGE } from "@/lib/config/display-labels/plain-names";
import { drawnAccountLabel, ownerAccountLabel } from "./account-notes";

type AccountBalances = EngineDecumulationYear["individualAccountBalances"];
type AccountNote = (ia: IndividualAccountYearBalance) => {
  note?: string;
  noteLocked?: boolean;
};

// getAllCategories() returns a fixed list — module-level so the account-sort
// comparators below don't call it (and re-scan .indexOf) twice per
// comparison on every render.
export const CATEGORY_ORDER = new Map(getAllCategories().map((c, i) => [c, i]));

/** One category's withdrawal lines: each account drawn from, or the
 *  category's Traditional and Roth totals when no account data exists. */
export function categoryWithdrawalItems(
  withdrawal: number,
  categoryAccounts: AccountBalances,
  catCfg: ReturnType<typeof getAccountTypeConfig>,
  dSlot: DecumulationSlot | undefined,
  yearRow: EngineDecumulationYear,
  deflate: ProjectionState["deflate"],
  noteFor: AccountNote,
): TooltipLineItem[] {
  const items: TooltipLineItem[] = [];
  // Per-account note: eligibility verdict and Roth basis draw-down merged into
  // one dim line under the amount (buildEligibilityNote).
  const buildNote = noteFor;
  if (withdrawal > 0) {
    // When a category holds several tracked accounts, show which were drawn
    // from rather than one Trad/Roth line per category; fall back to the
    // aggregate when no individual-account data exists.
    const withdrawingAccounts = categoryAccounts
      .filter((ia) => (ia.draw?.withdrawal ?? 0) > 0.01)
      .sort((a, b) => {
        const taxDiff =
          (isTaxFreeBucket(a.taxType) ? 1 : 0) -
          (isTaxFreeBucket(b.taxType) ? 1 : 0);
        if (taxDiff !== 0) return taxDiff;
        return (a.ownerName ?? a.name).localeCompare(b.ownerName ?? b.name);
      });
    if (withdrawingAccounts.length > 0) {
      for (const ia of withdrawingAccounts) {
        items.push({
          label: drawnAccountLabel(ia, categoryAccounts),
          amount: deflate(ia.draw!.withdrawal, yearRow.year),
          prefix: "-",
          taxType: itemTaxType(ia.category, ia.taxType),
          color: "red",
          ...buildNote(ia),
        });
      }
    } else if (
      catCfg.supportsRothSplit &&
      dSlot &&
      (dSlot.traditionalWithdrawal > 0 || dSlot.rothWithdrawal > 0)
    ) {
      if (dSlot.traditionalWithdrawal > 0)
        items.push({
          label: catCfg.displayLabel,
          amount: deflate(dSlot.traditionalWithdrawal, yearRow.year),
          prefix: "-",
          taxType: "traditional",
          color: "red",
        });
      if (dSlot.rothWithdrawal > 0)
        items.push({
          label: catCfg.displayLabel,
          amount: deflate(dSlot.rothWithdrawal, yearRow.year),
          prefix: "-",
          taxType: "roth",
          color: "red",
        });
    }
  }
  return items;
}

/** What is behind the year's tax, one line per fact it has: taxable Social Security, the rate on
 *  brokerage gains when brokerage was drawn, the Roth conversion and the Medicare surcharge. */
export function yearTaxLines(
  yearRow: EngineDecumulationYear,
  deflate: ProjectionState["deflate"],
): string[] {
  const money = (v: number) => formatCurrency(deflate(v, yearRow.year));
  const drewBrokerage = yearRow.slots.some(
    (s) => isTaxedAsGains(s.category) && s.withdrawal > 0,
  );
  return [
    ...(yearRow.taxableSS > 0
      ? [
          `Taxable Social Security: ${money(yearRow.taxableSS)} of ${money(yearRow.ssIncome)}`,
        ]
      : []),
    ...(drewBrokerage
      ? [`Capital-gains rate: ${formatPercent(yearRow.ltcgRate, 0)}`]
      : []),
    ...(yearRow.rothConversionAmount > 0
      ? [
          `Roth conversion: ${money(yearRow.rothConversionAmount)} (tax: ${money(yearRow.rothConversionTaxCost)})`,
        ]
      : []),
    ...(yearRow.irmaaCost > 0
      ? [
          `${MEDICARE_SURCHARGE}: ${money(yearRow.irmaaCost)} (${yearRow.irmaaPaid ? "on top of your budget" : "in your budget"})`,
        ]
      : []),
  ];
}

/** A slot's line in the row's debug view: its draw, split into Traditional
 *  and Roth for a Roth-split type only (a locked HSA's taxed draw sits in the
 *  traditional field too). */
export function slotDebugLine(
  slot: DecumulationSlot,
  deflate: ProjectionState["deflate"],
  year: number,
): string {
  const money = (v: number) => formatCurrency(deflate(v, year));
  const { displayLabel, supportsRothSplit } = getAccountTypeConfig(
    slot.category,
  );
  const split = supportsRothSplit
    ? ` (trad ${money(slot.traditionalWithdrawal)}, roth ${money(slot.rothWithdrawal)})`
    : "";
  return ` ${displayLabel}: -${money(slot.withdrawal)}${split}`;
}

/** The withdrawal total's lines: each account drawn from (or, on a run with
 *  no account rows, the draws by part), then what the year's lump sums paid
 *  of its spending, and what of them landed. */
export function totalWithdrawalItems(
  yearRow: EngineDecumulationYear,
  personFilter: ProjectionState["personFilter"],
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  deflate: ProjectionState["deflate"],
  noteFor: AccountNote,
): TooltipLineItem[] {
  const items: TooltipLineItem[] = [];
  if (yearRow.totalWithdrawal > 0) {
    // One line per account drawn from this year, so the user sees exactly
    // which account(s), whose, funded it. Ordered by category (accum order),
    // then traditional before roth, then owner name.
    const withdrawingAccounts = rowsShown(yearRow, personFilter)
      .filter((ia) => (ia.draw?.withdrawal ?? 0) > 0.01)
      .sort((a, b) => {
        const catDiff =
          (CATEGORY_ORDER.get(a.category) ?? 0) -
          (CATEGORY_ORDER.get(b.category) ?? 0);
        if (catDiff !== 0) return catDiff;
        const taxDiff =
          (isTaxFreeBucket(a.taxType) ? 1 : 0) -
          (isTaxFreeBucket(b.taxType) ? 1 : 0);
        if (taxDiff !== 0) return taxDiff;
        return (a.ownerName ?? a.name).localeCompare(b.ownerName ?? b.name);
      });
    if (withdrawingAccounts.length > 0) {
      for (const ia of withdrawingAccounts) {
        // This account's eligibility verdict + Roth basis draw-down on its own
        // line (`buildEligibilityNote`). Only accounts withdrawn from this
        // year appear.
        items.push({
          label: ownerAccountLabel(ia),
          amount: deflate(ia.draw!.withdrawal, yearRow.year),
          prefix: "-",
          taxType: itemTaxType(ia.category, ia.taxType),
          color: "red",
          group: catDisplayLabel[ia.category] ?? ia.category,
          ...noteFor(ia),
        });
      }
    } else {
      // No account rows: the draws by part, a Roth-split type's as
      // Traditional and Roth, any other type's under its own name.
      const drawn = (keep: (part: ShownPart) => boolean) =>
        shownTotal(yearRow, personFilter, "withdrawal", keep);
      const split = (part: ShownPart) =>
        getAccountTypeConfig(part.category).supportsRothSplit;
      const traditional = drawn((p) => split(p) && !isTaxFreeBucket(p.taxType));
      const roth = drawn((p) => split(p) && isTaxFreeBucket(p.taxType));
      if (traditional > 0)
        items.push({
          label: taxTypeLabel("preTax"),
          amount: deflate(traditional, yearRow.year),
          prefix: "-",
          color: "blue",
        });
      if (roth > 0)
        items.push({
          label: taxTypeLabel("taxFree"),
          amount: deflate(roth, yearRow.year),
          prefix: "-",
          color: "violet",
        });
      for (const sbCat of getAllCategories().filter(
        (c) => !ACCOUNT_TYPE_CONFIG[c].supportsRothSplit,
      )) {
        const sbWithdrawal = drawn((p) => p.category === sbCat);
        if (sbWithdrawal > 0)
          items.push({
            label: getAccountTypeConfig(sbCat).displayLabel,
            amount: deflate(sbWithdrawal, yearRow.year),
            prefix: "-",
            color: isTaxableCategory(sbCat) ? "amber" : "emerald",
          });
      }
    }
  }
  // What the year's lump sums paid of its spending never reached an account.
  if (yearRow.lumpSumToSpending)
    items.push({
      label: "Lump sum → this year's spending",
      amount: deflate(yearRow.lumpSumToSpending, yearRow.year),
      color: "emerald",
    });
  // Add lump sum items
  for (const ls of yearLumpSums) {
    items.push({
      label: ls.label
        ? `${ls.label} → ${ls.targetAccountName ?? catDisplayLabel[ls.targetAccount] ?? ls.targetAccount}`
        : `Lump sum → ${ls.targetAccountName ?? catDisplayLabel[ls.targetAccount] ?? ls.targetAccount}`,
      amount: deflate(ls.amount, yearRow.year),
      prefix: "+",
      color: "emerald",
    });
  }
  return items;
}

/** A category cell's color: green when lump sums outweigh the draw. */
export function categoryCellColor(
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  cat: AccountCategory,
  withdrawal: number,
) {
  const catLumps = lumpSumsForCategory(yearLumpSums, cat);
  const catLumpTotal = lumpSumTotal(catLumps);
  if (catLumpTotal > 0 && catLumpTotal > withdrawal)
    return STATUS_COLORS.green.text;
  return accountTextColor(cat);
}

/** A category cell's net figure: lump sums less the draw, signed. */
export function categoryCellText(
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  cat: AccountCategory,
  withdrawal: number,
  deflate: ProjectionState["deflate"],
  yearRow: EngineDecumulationYear,
) {
  const catLumps = lumpSumsForCategory(yearLumpSums, cat);
  const catLumpTotal = lumpSumTotal(catLumps);
  if (catLumpTotal > 0 && withdrawal > 0) {
    const net = catLumpTotal - withdrawal;
    return net >= 0
      ? `+${formatCurrency(deflate(net, yearRow.year))}`
      : `-${formatCurrency(deflate(Math.abs(net), yearRow.year))}`;
  }
  if (catLumpTotal > 0)
    return `+${formatCurrency(deflate(catLumpTotal, yearRow.year))}`;
  if (withdrawal > 0)
    return `-${formatCurrency(deflate(withdrawal, yearRow.year))}`;
  return "—";
}

/** A tax-type cell's color: green when lump sums outweigh the draw. */
export function taxTypeCellColor(
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  bucket: "preTax" | "taxFree" | "hsa" | "afterTax",
  bucketWithdrawal: number,
) {
  const bucketLumps = lumpSumsForBucket(yearLumpSums, bucket);
  const bucketLumpTotal = lumpSumTotal(bucketLumps);
  if (bucketLumpTotal > 0 && bucketLumpTotal > bucketWithdrawal)
    return STATUS_COLORS.green.text;
  return taxTypeTextColor(bucket);
}

/** A tax-type cell's net figure: lump sums less the draw, signed. */
export function taxTypeCellText(
  yearLumpSums: EngineDecumulationYear["config"]["lumpSums"],
  bucket: "preTax" | "taxFree" | "hsa" | "afterTax",
  bucketWithdrawal: number,
  deflate: ProjectionState["deflate"],
  yearRow: EngineDecumulationYear,
) {
  const bucketLumps = lumpSumsForBucket(yearLumpSums, bucket);
  const bucketLumpTotal = lumpSumTotal(bucketLumps);
  if (bucketLumpTotal > 0 && bucketWithdrawal > 0) {
    const net = bucketLumpTotal - bucketWithdrawal;
    return net >= 0
      ? `+${formatCurrency(deflate(net, yearRow.year))}`
      : `-${formatCurrency(deflate(Math.abs(net), yearRow.year))}`;
  }
  if (bucketLumpTotal > 0)
    return `+${formatCurrency(deflate(bucketLumpTotal, yearRow.year))}`;
  if (bucketWithdrawal > 0)
    return `-${formatCurrency(deflate(bucketWithdrawal, yearRow.year))}`;
  return "—";
}

/** The year's reinvested-money lines for the brokerage the excess lands in:
 *  the RMD's excess, reinvested ("+") or spent (a note), and Social Security
 *  past the need and its tax, always reinvested. */
export function reinvestedItems(
  yearRow: EngineDecumulationYear,
  deflate: ProjectionState["deflate"],
): TooltipLineItem[] {
  const items: TooltipLineItem[] = [];
  const { rmdExcessAmount, reinvested } = yearRow;
  if (rmdExcessAmount > 0.01)
    items.push(
      reinvested.rmd === 0
        ? {
            label: "Required withdrawal excess spent (not reinvested)",
            amount: deflate(rmdExcessAmount, yearRow.year),
            color: "gray",
          }
        : {
            label: "Required withdrawal excess reinvested",
            amount: deflate(rmdExcessAmount, yearRow.year),
            prefix: "+",
            color: "amber",
          },
    );
  if (reinvested.socialSecurity > 0.01)
    items.push({
      label: "Social Security above spending, reinvested",
      amount: deflate(reinvested.socialSecurity, yearRow.year),
      prefix: "+",
      color: "amber",
    });
  return items;
}
