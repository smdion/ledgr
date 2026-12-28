/**
 * What a headline figure is, and how one is read. A page's figures are an
 * object: a plain name to the value the page shows, read from the typed
 * answer. When a field moves inside an answer the type-check names the line
 * here to change, and the saved files stay as they are.
 *
 * A reader only reads: one that adds up would be a second calculation.
 */
import type { RouterOutputs } from "@/lib/trpc";
import { NUMBER_TEXT, round } from "../numbers";

/** A saved value: a number, a code (`on_track`), or null for "none". */
export type Value = number | string | boolean | null;
export type Figure = Value | { [key: string]: Figure };
/** One page's figures, by name. */
export type Page = Record<string, Figure>;

/** What a reader hands over: a number may still be the text a decimal
 *  column comes back as, or a date. */
export type Raw = Value | undefined | Date | { [key: string]: Raw };

type Answer<
  Routers,
  Path extends string,
> = Path extends `${infer Router}.${infer Rest}`
  ? Router extends keyof Routers
    ? Answer<Routers[Router], Rest>
    : never
  : Path extends keyof Routers
    ? Routers[Path]
    : never;

type Keys<T> = T extends unknown ? keyof T : never;
type Field<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : undefined
  : never;

/** An answer that comes in several shapes ("not set up", or the figures) as
 *  one: a field only some shapes have may be undefined. A field that no
 *  shape has is still a type error. */
export type AnyShape<T> = [T] extends [readonly unknown[] | Value]
  ? T
  : { [K in Keys<NonNullable<T>>]: Field<NonNullable<T>, K> };

export const anyShape = <T>(answer: T): AnyShape<T> | undefined =>
  (answer ?? undefined) as AnyShape<T> | undefined;

/** A query's answer, by its path and variant (procedures.ts); undefined
 *  when this household has nothing to call it with. */
export type Read = <Path extends string>(
  path: Path,
  variant?: string,
) => AnyShape<Answer<RouterOutputs, Path>> | undefined;

/** The value as it is saved. "None" is null for a whole figure; inside one,
 *  a person, account or year with no value is left out. */
export function figure(raw: Raw): Figure {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return round(raw);
  if (typeof raw === "string")
    return NUMBER_TEXT.test(raw) ? round(Number(raw)) : raw;
  if (typeof raw === "boolean") return raw;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  const kept = Object.entries(raw)
    .map(([key, value]) => [key, figure(value)] as const)
    .filter(([, value]) => value !== null);
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}

export const page = (figures: Record<string, Raw>): Page =>
  Object.fromEntries(
    Object.entries(figures).map(([name, raw]) => [name, figure(raw)]),
  );

type Key = string | number;

/** One value for each row, by its key. Two rows with one key would hide one
 *  of them, so that throws. */
export function by<Row>(
  rows: readonly Row[] | null | undefined,
  key: (row: Row) => Key,
  value: (row: Row) => Raw,
): Record<string, Raw> {
  const out: Record<string, Raw> = {};
  for (const row of rows ?? []) {
    const name = String(key(row));
    if (name in out) throw new Error(`two rows are both named "${name}"`);
    out[name] = value(row);
  }
  return out;
}

/** Several figures of the same rows: each column's name to its value for
 *  every row. */
export function table<Row>(
  rows: readonly Row[] | null | undefined,
  key: (row: Row) => Key,
  columns: Record<string, (row: Row) => Raw>,
): Record<string, Raw> {
  return Object.fromEntries(
    Object.entries(columns).map(([name, value]) => [
      name,
      by(rows, key, value),
    ]),
  );
}
