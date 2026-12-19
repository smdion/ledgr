"use client";

/**
 * What the plan's contributions buy: the Coast FIRE reading's sentence, as the
 * Retirement page words it. Always the plan's active profiles, whichever one this page is showing.
 */
import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { usePlanEngineInput } from "@/lib/hooks/use-plan-engine-input";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";

/** `shownBelow`: notes the page shows itself (the same text), left out here
 *  so each is shown once. */
export function CoastFireNote({ shownBelow = [] }: { shownBelow?: string[] }) {
  const { input, ready } = usePlanEngineInput();
  const { data } = trpc.projection.readings.getCoastFire.useQuery(input, {
    enabled: ready,
    // Always re-read: a Coast FIRE run made on the Retirement page shows at once.
    staleTime: 0,
  });
  if (!data?.sentence) return null;
  return (
    <>
      <p className="text-caption text-muted -mt-2 mb-3">
        {data.sentence} —{" "}
        <Link href="/retirement" className="text-blue-600 hover:underline">
          see Coast FIRE on Retirement
        </Link>
        .
      </p>
      {/* The input's setup notes, as the Retirement page shows them. */}
      <EngineWarnings
        warnings={data.notes.filter((n) => !shownBelow.includes(n))}
      />
    </>
  );
}
