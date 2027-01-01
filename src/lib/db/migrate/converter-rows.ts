/** Rows as data converters read them (no import from migration-converters.ts): snake_case; a boolean
 *  true/false (PostgreSQL) or 1/0 (SQLite); a decimal "50.00" or "50", so compare numbers, never
 *  text; JSON an object or text; a timestamp ISO text or epoch seconds. */

type Row = Record<string, unknown>;

export const isRow = (v: unknown): v is Row =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A JSON column in either dialect's form, parsed; undefined for text
 *  that isn't JSON. */
export function parsedJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** What a converter gets besides its tables: the encryption key, read only
 *  when it asks, so an install with nothing to encrypt starts without one;
 *  and the upgrade's day (or the restore's), one clock read per run. */
export type ConverterContext = {
  readonly encryptionKey: () => Buffer;
  readonly upgradeDay: () => Date;
};
