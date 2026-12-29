import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import { EngineWarnings } from "../engine-warnings";
import { ProjectionHeroKpis } from "../projection-hero-kpis";
import type { ProjectionState, ReportMode } from "../projection-table-types";
import { WhyResultsDiffer } from "../why-results-differ";

export function HeroKpisPanel({
  reportMode,
  engineQuery,
  state,
}: {
  reportMode: ReportMode;
  engineQuery: ProjectionState["engineQuery"];
  state: ProjectionState;
}) {
  const mark = socialSecurityMark(state.enginePerPersonSettings ?? []);
  return (
    <div className={reportMode === "advisor" ? undefined : "print:hidden"}>
      {engineQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="border-subtle bg-surface-primary/40 min-h-[128px] animate-pulse rounded-lg border p-3 [animation-duration:1.8s]"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <div className="bg-surface-strong/20 h-2.5 w-20 rounded" />
              <div className="bg-surface-strong/20 mt-4 h-8 w-24 rounded" />
              <div className="bg-surface-strong/20 mt-2 h-2 w-16 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <ProjectionHeroKpis state={state} />
      )}
      {mark && (
        // The printed report has it on its cover.
        <div className="mt-3 print:hidden">
          <EngineWarnings warnings={[mark]} />
        </div>
      )}
      <WhyResultsDiffer viewSimulation={state.viewSimulation} />
    </div>
  );
}
