/**
 * What the move to one glide path per profile set aside and told the household
 * (`growth_model_merge`, written by the tag-0035 converter), read leniently: an entry or note
 * this version can't read is kept as stored and left out of the view, so its place still counts.
 */
import { mixIssueOf, type MixIssue } from "./growth-model";
import { wireMix } from "./growth-edit";
import type { GlidePathEntry } from "./random";

const SOURCES = ["benchmarks", "custom", "preset"] as const;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The stored value's two lists, and anything else it holds (kept on a write). */
export function readMerge(value: unknown) {
  const held = isObject(value) ? value : {};
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  return {
    ...held,
    setAside: list(held["setAside"]),
    notes: list(held["notes"]),
  };
}
export type StoredMerge = ReturnType<typeof readMerge>;

/** A stored mix (ages, each class id's share) as a glide path; null when it isn't one. */
function mixOf(value: unknown): GlidePathEntry[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const entries: readonly unknown[] = value;
  const mix: GlidePathEntry[] = [];
  for (const entry of entries) {
    if (!isObject(entry) || !isObject(entry["allocations"])) return null;
    const age = entry["age"];
    if (typeof age !== "number" || !Number.isInteger(age)) return null;
    const allocations: Record<number, number> = {};
    for (const [id, share] of Object.entries(entry["allocations"])) {
      if (!/^\d+$/.test(id) || typeof share !== "number") return null;
      allocations[Number(id)] = share;
    }
    mix.push({ age, allocations });
  }
  return new Set(mix.map((m) => m.age)).size === mix.length ? mix : null;
}

export type SetAsideEntry = {
  index: number;
  source: (typeof SOURCES)[number];
  readable: boolean;
  mix: GlidePathEntry[] | null;
  preset: string | null;
};

function entryOf(raw: unknown, index: number): SetAsideEntry | null {
  if (!isObject(raw)) return null;
  const source = SOURCES.find((s) => s === raw["source"]);
  if (!source) return null;
  const mix = mixOf(raw["rows"]);
  const preset = typeof raw["preset"] === "string" ? raw["preset"] : null;
  const readable = mix !== null || preset !== null;
  return { index, source, readable, mix, preset };
}

/** The entries this version can read, each at its place in the stored list. */
export function setAsideEntries(merge: StoredMerge): SetAsideEntry[] {
  return merge.setAside.flatMap((raw, index) => entryOf(raw, index) ?? []);
}

/** What stops an entry from becoming a profile's glide path today, or "none": its mix's issue
 *  under the active classes, `no_rows` for a value that couldn't be read or a preset that is
 *  not a system glide path. */
export function setAsideIssue(
  entry: SetAsideEntry,
  activeIds: ReadonlySet<number>,
  systemKeys: readonly string[],
): MixIssue {
  if (entry.mix) return mixIssueOf(entry.mix, activeIds);
  return entry.preset !== null && systemKeys.includes(entry.preset)
    ? "none"
    : "no_rows";
}

/** The view the screen reads: each readable entry with whether it can be used, and each note. */
export function mergeView(
  merge: StoredMerge,
  activeIds: ReadonlySet<number>,
  systemKeys: readonly string[],
) {
  return {
    setAside: setAsideEntries(merge).map((e) => {
      const issue = setAsideIssue(e, activeIds, systemKeys);
      return {
        index: e.index,
        source: e.source,
        readable: e.readable,
        rows: e.mix ? wireMix(e.mix) : null,
        preset: e.preset,
        canUse: issue === "none",
        issue,
      };
    }),
    notes: readableNotes(merge),
  };
}

/** The notes this version can read, each at its place in the stored list. */
export function readableNotes(merge: StoredMerge) {
  return merge.notes.flatMap((raw, index) => {
    if (!isObject(raw) || typeof raw["kind"] !== "string") return [];
    const value = raw["value"];
    return [
      {
        index,
        kind: raw["kind"],
        ...(typeof value === "string" && { value }),
      },
    ];
  });
}

/** A list with the item at `index` replaced by `by`, or taken out when `by` is undefined. */
export function replacedAt(
  list: readonly unknown[],
  index: number,
  by?: unknown,
): unknown[] {
  return list.flatMap((item, i) =>
    i !== index ? [item] : by === undefined ? [] : [by],
  );
}

/** A profile's previous Custom rows as a set-aside entry, so using another mix loses nothing. */
export function customSetAside(mix: readonly GlidePathEntry[]) {
  return { source: "custom", readable: true, rows: [...mix] };
}
