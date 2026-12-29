/** Advisor report cover: title/date (via ReportHeader) plus a plan-verdict
 *  badge. The verdict comes from lib/pure/advice/report/executive-summary.ts. */
import type { ReportVerdict } from "@/lib/pure/advice/report/types";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { ReportHeader } from "./report-header";

export function ReportCover({
  peopleNames,
  generatedAt,
  verdict,
  socialSecurityMark,
}: {
  peopleNames: string[];
  generatedAt: Date;
  verdict: ReportVerdict;
  /** Whose Social Security isn't entered, under the verdict; null when none is missing. */
  socialSecurityMark: string | null;
}) {
  return (
    <div>
      <ReportHeader peopleNames={peopleNames} generatedAt={generatedAt} />
      <div
        className={`inline-block rounded px-3 py-1.5 text-sm font-medium ${
          verdict.onTrack
            ? `border border-green-200 bg-green-50 ${STATUS_COLORS.green.text}`
            : `border border-amber-200 bg-amber-50 ${STATUS_COLORS.amber.text}`
        }`}
      >
        {verdict.headline}
      </div>
      {socialSecurityMark && (
        <p className="mt-2 text-sm">{socialSecurityMark}</p>
      )}
    </div>
  );
}
