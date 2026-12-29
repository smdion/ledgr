/** The first-run wizard's filing status question. It has no default: Ledgr asks, never guesses,
 *  and the People step can't be left without an answer. */
import {
  FILING_STATUS_ORDER,
  parseReturnFilingStatus,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import { filingStatusLabel } from "@/lib/config/display-labels";

export function FilingStatusQuestion({
  status,
  setStatus,
}: {
  /** Null until one is chosen. */
  status: ReturnFilingStatus | null;
  setStatus: (status: ReturnFilingStatus | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-primary font-medium">
        How does your household file its tax return?
      </span>
      <span className="text-muted text-sm">
        It sets this year&apos;s tax brackets and the projection&apos;s. Each
        job&apos;s W-4 starts from it. You can change it on the Taxes page.
      </span>
      <select
        aria-label="Filing status on your tax return"
        value={status ?? ""}
        onChange={(e) => setStatus(parseReturnFilingStatus(e.target.value))}
        className="bg-surface-primary text-primary border-default w-full rounded-lg border px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none sm:w-72"
      >
        <option value="">Choose…</option>
        {FILING_STATUS_ORDER.map((s) => (
          <option key={s} value={s}>
            {filingStatusLabel(s)}
          </option>
        ))}
      </select>
    </label>
  );
}
