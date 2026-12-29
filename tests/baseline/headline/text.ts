/** The words saved beside the figures: the plan's notes, and why each
 *  account is open or locked in a retired year. A change here is a changed
 *  warning, or money opening in another year. */
import { by, page, type Page, type Read } from "./figures";
import { byAccount } from "./plan";

export function planText(read: Read): Record<string, Page> {
  const result = read("projection.computeProjection")?.result;
  const years = result?.projectionByYear ?? [];
  // One text, a note a line: an amount that changes in a note is then a
  // moved figure (scripts/baseline-diff.ts).
  const lines = (notes: readonly string[] | undefined) =>
    notes?.length ? notes.join("\n") : undefined;
  return {
    "Plan notes": page({
      "For the plan": lines(result?.warnings),
      "For a year": by(
        years,
        (y) => y.year,
        (y) => lines(y.warnings),
      ),
    }),
    "Why an account is open or locked": page(
      byAccount(years, (a) => {
        const reason = a.draw?.reason;
        if (!reason) return undefined;
        const gate = "gate" in reason ? `:${reason.gate}` : "";
        const locked = a.draw?.eligibilityLocked ? "locked" : "open";
        return `${locked}:${reason.kind}${gate}`;
      }),
    ),
  };
}
