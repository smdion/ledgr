/** Advisor report risk watchlist: RMD shortfalls and IRMAA surcharges, from the engine's
 *  structured fields (never `warnings[]` text). Consecutive years with the same condition
 *  collapse into one range, which points to the year table instead of an amount. */
import { MEDICARE_SURCHARGE } from "@/lib/config/display-labels/plain-names";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types/index";
import { formatCurrency } from "@/lib/utils/format";

interface WatchlistItem {
  startYear: number;
  endYear: number;
  detail: string;
  severity: "info" | "warning";
}

export interface WatchlistSection {
  items: WatchlistItem[];
  narrative: string;
}

type FlagKind = "rmd-shortfall" | "irmaa";

interface YearFlag {
  year: number;
  kind: FlagKind;
  severity: "info" | "warning";
  /** Deflated: the exact figure a single-year (unranged) entry's sentence states. */
  amount: number;
}

function singleYearDetail(flag: YearFlag): string {
  switch (flag.kind) {
    case "rmd-shortfall":
      return `Required withdrawal shortfall of ${formatCurrency(flag.amount)} — this portion couldn't be forced out as a real taxable distribution, which can trigger a 25% excise tax on the shortfall.`;
    case "irmaa":
      return `Medicare surcharge of ${formatCurrency(flag.amount)} due to income two years earlier.`;
  }
}

function rangeDetail(kind: FlagKind, yearCount: number): string {
  switch (kind) {
    case "rmd-shortfall":
      return `Required withdrawal shortfall in each of these ${yearCount} years — this can trigger a 25% excise tax on the shortfall each year. See the year-by-year table for exact amounts.`;
    case "irmaa":
      return `Medicare surcharge in each of these ${yearCount} years. See the year-by-year table for exact amounts.`;
  }
}

/** Each with its short form: this can be the first place the report names them. */
const KIND_LABEL: Record<FlagKind, string> = {
  "rmd-shortfall": "a required withdrawal (RMD) shortfall",
  irmaa: `a ${MEDICARE_SURCHARGE}`,
};

export function buildWatchlist(
  decumulationYears: EngineDecumulationYear[],
  deflate: (v: number, year: number) => number,
): WatchlistSection {
  const flags: YearFlag[] = [];

  for (const y of decumulationYears) {
    if (y.rmdShortfallAmount > 0) {
      flags.push({
        year: y.year,
        kind: "rmd-shortfall",
        severity: "warning",
        amount: deflate(y.rmdShortfallAmount, y.year),
      });
    }
    if (y.irmaaCost > 0) {
      flags.push({
        year: y.year,
        kind: "irmaa",
        severity: "info",
        amount: deflate(y.irmaaCost, y.year),
      });
    }
  }

  // Group each kind's own years into consecutive runs — a household can
  // have an RMD-shortfall run and an IRMAA run overlapping the same years;
  // each kind is grouped independently.
  const items: WatchlistItem[] = [];
  const kinds: FlagKind[] = ["rmd-shortfall", "irmaa"];
  for (const kind of kinds) {
    const kindFlags = flags
      .filter((f) => f.kind === kind)
      .sort((a, b) => a.year - b.year);
    let i = 0;
    while (i < kindFlags.length) {
      let j = i;
      while (
        j + 1 < kindFlags.length &&
        kindFlags[j + 1]!.year === kindFlags[j]!.year + 1
      ) {
        j++;
      }
      const run = kindFlags.slice(i, j + 1);
      const first = run[0]!;
      items.push({
        startYear: first.year,
        endYear: run[run.length - 1]!.year,
        severity: first.severity,
        detail:
          run.length === 1
            ? singleYearDetail(first)
            : rangeDetail(kind, run.length),
      });
      i = j + 1;
    }
  }
  items.sort((a, b) => a.startYear - b.startYear);

  const parts: string[] = [];
  for (const kind of kinds) {
    const count = flags.filter((f) => f.kind === kind).length;
    if (count > 0) {
      parts.push(
        `${count} year${count !== 1 ? "s" : ""} with ${KIND_LABEL[kind]}`,
      );
    }
  }

  const narrative =
    parts.length === 0
      ? "No Medicare surcharges (IRMAA) or required withdrawal (RMD) shortfalls were found in your projection."
      : `Across your retirement, this projection has ${parts.join(", ")}. See below for the specific years.`;

  return { items, narrative };
}
