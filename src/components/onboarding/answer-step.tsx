/** The first-run wizard's last step: the saved household's first answer, from the plan verdict
 *  reading (the one the Dashboard and the report show). The household is saved by now. */
import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { LINK_CLASS } from "@/components/ui/settings-link";
import { Skeleton } from "@/components/ui/skeleton";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { firstAnswerSentence } from "@/lib/config/display-labels/first-answer";

export function AnswerStep({
  savings,
}: {
  /** The total typed in the Savings step; null when no account was entered. */
  savings: number | null;
}) {
  return (
    <div className="flex flex-col gap-6 py-4">
      <h2 className="text-primary text-center text-2xl font-bold">
        Your first answer
      </h2>
      <FirstAnswer savings={savings} />
      <p className="text-muted text-center text-sm">
        To sign in with Authentik, open Access Control in Settings.
      </p>
    </div>
  );
}

function FirstAnswer({ savings }: { savings: number | null }) {
  const verdict = trpc.projection.readings.getPlanVerdict.useQuery();
  if (queryPending(verdict) || !verdict.data)
    return (
      <QueryBoundary
        query={verdict}
        what="your first answer"
        fallback={<Skeleton className="h-8 w-full" />}
      />
    );
  const { baseline, notes } = verdict.data;
  if ("absent" in baseline)
    return baseline.why && <NotConfiguredNotice reason={baseline.why} />;
  const { snapshot } = EMPTY_PAGE_LINKS;
  return (
    <>
      <p className="text-primary text-center text-lg">
        {firstAnswerSentence(baseline, savings)}
      </p>
      <p className="text-muted text-center text-sm">
        {savings === null ? (
          <>
            Enter what you&apos;ve saved to see your own answer.{" "}
            <Link href={snapshot.href} className={LINK_CLASS}>
              {snapshot.label}
            </Link>
          </>
        ) : (
          "This counts only the accounts you entered, and nothing you'll save from now on."
        )}
      </p>
      <EngineWarnings warnings={notes} />
    </>
  );
}
