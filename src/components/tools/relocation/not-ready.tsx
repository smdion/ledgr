import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import type { RouterOutputs } from "@/lib/trpc";

/** Why the relocation analysis has nothing to show: the projection's own notice when it has no
 *  growth rate, else what it needs. */
export function RelocationNotReady({
  analysis,
}: {
  analysis:
    RouterOutputs["projection"]["computeRelocationAnalysis"] | undefined;
}) {
  if (analysis && "notConfigured" in analysis)
    return <NotConfiguredNotice reason={analysis.notConfigured} />;
  return (
    <p className="text-muted text-sm">
      This needs a budget profile and retirement settings (Profiles page).
    </p>
  );
}
