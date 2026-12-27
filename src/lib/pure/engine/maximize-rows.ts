/** Auto Maximize rows: after year 0 such a row's yearly money is the room its limit leaves after
 *  the other rows' money and the year's employer money, as the cap pass sizes it. */
import type { ContributionSpec } from "./types/contribution-spec";
import { getLimitGroup } from "../../config/account-types";
import { returnSpouses } from "../../config/filing-status";
import { safeDivide, sumBy } from "../../utils/math";
import { limitCoverage } from "../contributions/limit-coverage";
import {
  capAfterHeld,
  capSpecMoney,
  specHolders,
  type CappedSpecs,
  type YearCapInput,
} from "./spec-caps";

/** The specs with Auto Maximize off: year 0 keeps each row's stored amount, this year's room. */
export const withStoredAmounts = <S extends ContributionSpec>(
  specs: readonly S[],
): S[] => specs.map((s) => (s.maximize ? { ...s, maximize: undefined } : s));

/** Who shares a maximize row's room: its holder (`holders`) in its limit group, or the return's
 *  spouses where they share one family limit; null when it doesn't maximize or has no IRS limit. */
function roomKeys(
  specs: readonly ContributionSpec[],
  holders: readonly string[],
  year: YearCapInput,
) {
  const { filingStatus } = year.ctx;
  const spouses = returnSpouses(filingStatus, year.people);
  const coverage = specs.map((s) => ({
    personId: s.personId ?? null,
    accountType: s.category,
    hsaCoverageType: s.hsaCoverageType ?? null,
  }));
  return specs.map((s, i) => {
    const group = getLimitGroup(s.category);
    if (!s.maximize || group === null) return null;
    const shared = limitCoverage(s.category, filingStatus, coverage, spouses);
    const pid = s.personId ?? null;
    const who =
      shared.sharedFamily && shared.pooled(pid) ? "household" : holders[i]!;
    return `${who}:${group}`;
  });
}

/**
 * Each spec's yearly money (`money`, in spec order), a maximize row's replaced by its room: what the
 * cap pass lets its people still put in once the other rows are in, split among the rows sharing
 * it by `weight` (splitByWeight), times `part`. With no bound, a row keeps its money.
 */
export function maximizedMoney(
  specs: readonly ContributionSpec[],
  money: readonly number[],
  year: YearCapInput,
): readonly number[] {
  const holders = specHolders(specs);
  const keys = roomKeys(specs, holders, year);
  if (keys.every((k) => k === null)) return money;
  const { capped } = capSpecMoney(
    specs,
    money.map((m, i) => (keys[i] === null ? m : 0)),
    year,
  );
  // Row i's holder's most for its group (maxEmployee) less what their other rows there put in.
  const own = keys.map((key, i) => {
    const most = capped[i]!.maxEmployee;
    if (key === null || most === null) return null;
    const theirs = capped.filter(
      (c, x) =>
        keys[x] === null &&
        holders[x] === holders[i] &&
        c.group === capped[i]!.group,
    );
    return Math.max(0, most - sumBy(theirs, (c) => c.cappedAnnual));
  });
  // A room with a row the pass can't bound keeps its rows' money.
  const sized = keys.map(
    (key) => key !== null && keys.every((k, x) => k !== key || own[x] !== null),
  );
  // The room: each row asks its person's most in one pass after the other rows' money, so a shared
  // limit (a family HSA's base, a joint row's) counts once and an IRA sees the pre-tax rows' pay.
  // The others hold what the first pass let in: a job's pay can stop a row below its ask.
  const kept = capAfterHeld(
    specs,
    money.map((m, i) =>
      keys[i] === null ? capped[i]!.cappedAnnual : sized[i] ? 0 : m,
    ),
    own.map((o, i) => (sized[i] ? o! : 0)),
    year,
  );
  const out = [...money];
  for (const key of new Set(keys.filter((k, i) => sized[i]))) {
    const peers = keys.flatMap((k, j) => (k === key ? [j] : []));
    const split = splitByWeight(
      sumBy(peers, (j) => kept[j]!),
      peers.map((j) => specs[j]!.maximize!.weight),
      peers.map((j) => own[j]!),
    );
    peers.forEach((j, k) => (out[j] = split[k]! * specs[j]!.maximize!.part));
  }
  return out;
}

/** `room` split by `weights` (equally when all are 0), none past its `most` (its own person's
 *  room); what a row can't take goes to the others by their weights. */
function splitByWeight(
  room: number,
  weights: readonly number[],
  most: readonly number[],
): number[] {
  const out = weights.map(() => 0);
  let open = weights.map((_, k) => k);
  let left = room;
  while (open.length > 0) {
    const total = sumBy(open, (k) => weights[k]!);
    const shareOf = (k: number) =>
      left * safeDivide(weights[k]!, total, 1 / open.length);
    const full = open.filter((k) => shareOf(k) >= most[k]!);
    if (full.length === 0) {
      for (const k of open) out[k] = shareOf(k);
      break;
    }
    for (const k of full) out[k] = most[k]!;
    left = Math.max(0, left - sumBy(full, (k) => most[k]!));
    open = open.filter((k) => !full.includes(k));
  }
  return out;
}

/**
 * The cap pass on `money` with each maximize row at its room (maximizedMoney). A maximize row's
 * cut is never over: its money was sized to what the limits leave, so the cut overflows nothing.
 */
export function capAtRoom(
  specs: readonly ContributionSpec[],
  money: readonly number[],
  year: YearCapInput,
): CappedSpecs {
  const passed = capSpecMoney(specs, maximizedMoney(specs, money, year), year);
  const capped = passed.capped.map((c, i) =>
    specs[i]!.maximize ? { ...c, annual: c.cappedAnnual, overBy: 0 } : c,
  );
  return { ...passed, capped };
}
