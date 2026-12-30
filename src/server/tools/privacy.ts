/** What the chat may send the model of a household's text: every answer is
 *  `shareable` (no memo, no account number in any string); typed text goes
 *  out `untrusted`, capped and marked as data, never instructions. */
import { maskNumbers } from "@/lib/utils/mask-numbers";

/** Text a person typed, as the model is sent it. */
export type Untrusted = { untrusted: string };

/** Caps for household-entered text: a name or label, and a sentence
 *  (a warning or note that can quote a name). */
export const LABEL_LIMIT = 80;
export const NOTE_LIMIT = 400;

/** Household-entered `text`, numbers masked, then capped at `limit`
 *  characters (masking first, so a cap never leaves part of a number). */
export function untrusted(text: string, limit: number): Untrusted {
  const chars = Array.from(maskNumbers(text));
  if (chars.length <= limit) return { untrusted: chars.join("") };
  return { untrusted: `${chars.slice(0, limit - 1).join("")}…` };
}

/** Each of `texts` through `untrusted` (warnings, notes). */
export function untrustedAll(
  texts: readonly string[],
  limit = NOTE_LIMIT,
): Untrusted[] {
  return texts.map((t) => untrusted(t, limit));
}

const MEMO_KEY = /^memos?$/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const isUntrusted = (value: unknown): value is Untrusted =>
  isPlainObject(value) &&
  Object.keys(value).length === 1 &&
  typeof value.untrusted === "string";

/** The key typed text goes out under: `name` becomes `typedName`. */
const typedKey = (key: string) =>
  `typed${key.charAt(0).toUpperCase()}${key.slice(1)}`;

/**
 * `value` as the model reads it: a field `x` holding typed text, or a list of it, goes out as
 * `typedX` with the plain text. No wrapper reaches the model, so none is copied into an answer;
 * the key marks the text as the household's, data and never an instruction.
 */
export function typedForModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(typedForModel);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => {
      if (isUntrusted(v)) return [typedKey(key), v.untrusted];
      if (Array.isArray(v) && v.length > 0 && v.every(isUntrusted))
        return [typedKey(key), v.map((t) => t.untrusted)];
      return [key, typedForModel(v)];
    }),
  );
}

/**
 * `value` as it may leave: every string's account-number-like runs masked
 * and every `memo`/`memos` property dropped, at any depth. Numbers, dates
 * and anything that isn't a plain object or array pass unchanged.
 */
export function shareable(value: unknown): unknown {
  if (typeof value === "string") return maskNumbers(value);
  if (Array.isArray(value)) return value.map(shareable);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !MEMO_KEY.test(key))
      .map(([key, v]) => [key, shareable(v)]),
  );
}
