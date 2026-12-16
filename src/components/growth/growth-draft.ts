import type {
  GrowthRates,
  ProfileGrowthModel,
} from "@/lib/config/growth-model.schema";

/** A fraction as percent text at the column's 6 decimals (0.333333 is "33.3333"). */
function fractionToPercentText(fraction: number): string {
  return String(Math.round(fraction * 1e6) / 1e4);
}

/** Percent text as a fraction at 6 decimals, so an unchanged edit saves the stored value.
 *  Text with no number (a cleared field) is null: no value, never 0. */
function percentTextToFraction(text: string): number | null {
  if (text.trim() === "") return null;
  const percent = Number(text);
  return Number.isFinite(percent) ? Math.round(percent * 1e4) / 1e6 : null;
}

type Rows = ProfileGrowthModel["rows"];
type RateRows = GrowthRates["line"];

/** A mix editor's rows: each class's share as typed whole-percent text. */
export type MixDraft = { age: number; cells: Record<number, string> }[];

/** A mix save's rows, as the contract takes them. */
export type MixSaveRows = {
  age: number;
  allocations: { assetClassId: number; share: number }[];
}[];

/** A rate editor's rows: age and percent as typed text. */
export type RateDraft = { id: number; age: string; percent: string }[];

/** The next free row id of a rate editor. */
export function nextRateId(draft: RateDraft): number {
  return Math.max(-1, ...draft.map((d) => d.id)) + 1;
}

/** The stored mix as editor rows. A class a row doesn't name starts at 0 only when the row's
 *  named shares already add up to 100%; otherwise it starts empty, never a guessed 0. */
export function mixDraft(
  rows: Rows,
  assetClasses: ProfileGrowthModel["assetClasses"],
): MixDraft {
  return rows.map((row) => {
    const total = row.allocations.reduce((sum, a) => sum + a.share, 0);
    const absent = Math.abs(total - 1) <= 1e-4 ? "0" : "";
    return {
      age: row.age,
      cells: Object.fromEntries(
        assetClasses.map((ac) => {
          const share = row.allocations.find((a) => a.assetClassId === ac.id);
          return [ac.id, share ? fractionToPercentText(share.share) : absent];
        }),
      ),
    };
  });
}

/** The editor's rows as a save's rows, or the first problem in words. A cleared cell is
 *  a problem, not 0%; each age must add up to 100%. */
export function mixDraftRows(
  draft: MixDraft,
  assetClasses: ProfileGrowthModel["assetClasses"],
): { rows: MixSaveRows } | { problem: string } {
  const out: MixSaveRows = [];
  for (const row of draft) {
    const allocations: MixSaveRows[number]["allocations"] = [];
    let total = 0;
    for (const ac of assetClasses.filter((c) => c.isActive)) {
      const share = percentTextToFraction(row.cells[ac.id] ?? "");
      if (share === null)
        return { problem: `Age ${row.age}: fill in ${ac.name}.` };
      total += share;
      allocations.push({ assetClassId: ac.id, share });
    }
    if (Math.abs(total - 1) > 1e-4)
      return {
        problem: `Age ${row.age} adds up to ${Math.round(total * 1000) / 10}%, not 100%.`,
      };
    out.push({ age: row.age, allocations });
  }
  return { rows: out };
}

/** The stored rates as editor rows, percent as typed text. */
export function rateDraft(rows: RateRows): RateDraft {
  return rows.map((r, id) => ({
    id,
    age: String(r.age),
    percent: fractionToPercentText(Number(r.rate)),
  }));
}

/** The editor's rates as a save's rows, or the first problem in words. A cleared age or
 *  rate is a problem, not 0. */
export function rateDraftRows(
  draft: RateDraft,
): { rows: { age: number; rate: string }[] } | { problem: string } {
  const rows: { age: number; rate: string }[] = [];
  for (const row of draft) {
    const age = row.age.trim() === "" ? NaN : Number(row.age);
    const rate = percentTextToFraction(row.percent);
    if (isNaN(age)) return { problem: "Fill in every age." };
    if (!Number.isInteger(age))
      return { problem: `Age ${row.age}: use a whole number of years.` };
    if (rate === null) return { problem: `Age ${age}: fill in the rate.` };
    rows.push({ age, rate: String(rate) });
  }
  return { rows };
}
