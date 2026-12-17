/** An asset class as the shipped presets file holds it: its figures and where they come from. */
import {
  RETURN_FIGURE_KIND_VALUES,
  type ReturnFigureKind,
} from "../../config/enum-values";

export type ShippedAssetClass = {
  name: string;
  mean_return: number;
  std_dev: number;
  sort_order: number;
  is_active: boolean;
  /** The published series the figures come from, or "Ledgr estimate, unsourced". */
  source: string;
  /** The first and last year that series covers; both null when unsourced. */
  first_year: number | null;
  last_year: number | null;
  kind: ReturnFigureKind;
};

/** A row's keys, which the seed writes as asset_class_params' columns. */
const CLASS_KEYS: ReadonlySet<string> = new Set([
  "name",
  "mean_return",
  "std_dev",
  "sort_order",
  "is_active",
  "source",
  "first_year",
  "last_year",
  "kind",
] satisfies (keyof ShippedAssetClass)[]);

const isYear = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v);

/** Calls `fail` for a class row with a key outside its type, without a text
 *  source, with years that are not a span of whole years (or both null), or
 *  with a kind the sampler doesn't read. */
export function checkShippedClass(
  c: {
    name: string;
    source?: unknown;
    first_year?: unknown;
    last_year?: unknown;
    kind?: unknown;
  },
  fail: (why: string) => void,
): void {
  for (const key of Object.keys(c))
    if (!CLASS_KEYS.has(key)) fail(`${c.name} has an unknown key ${key}`);
  if (typeof c.source !== "string") fail(`${c.name} has no source`);
  const span =
    isYear(c.first_year) && isYear(c.last_year)
      ? c.first_year <= c.last_year
      : c.first_year === null && c.last_year === null;
  if (!span) fail(`${c.name}'s years are not a span of whole years`);
  if (!RETURN_FIGURE_KIND_VALUES.some((k) => k === c.kind))
    fail(`${c.name}'s figure kind is unknown`);
}
