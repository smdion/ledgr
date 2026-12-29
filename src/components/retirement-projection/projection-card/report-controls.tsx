/** The report gate and the advisor report's root; the print links are `PrintLinks`. */
import type { ProjectionState } from "../projection-table-types";
import { ReportRoot } from "../report/report-root";
import { reportCoastFire } from "../report/report-coast-fire";
import { ReportGateModal } from "../report/report-gate-modal";
import type { useProjectionReport } from "./use-projection-report";

export function ReportControls({
  state,
  report,
}: {
  state: ProjectionState;
  report: ReturnType<typeof useProjectionReport>;
}) {
  const {
    result,
    isRerunning,
    runMonteCarlo,
    mcQuery,
    deflate,
    engineSettings,
    decumulationExpenses,
    enginePerPersonSettings,
    bracketOptimizerResult,
  } = state;
  const { reportMode, gateFailure, setGateFailure } = report;
  return (
    <>
      {gateFailure && (
        <ReportGateModal
          failure={gateFailure}
          isRunning={isRerunning}
          onRunSimulation={() => {
            runMonteCarlo();
            setGateFailure(null);
          }}
          onCancel={() => setGateFailure(null)}
        />
      )}

      {/* Advisor report only: hidden on screen, printed once the gate passed. */}
      {reportMode === "advisor" && result && mcQuery.data?.result && (
        <div className="hidden print:block">
          <ReportRoot
            projectionResult={result}
            mcResult={mcQuery.data.result}
            deflate={deflate}
            coastFire={reportCoastFire(state)}
            planPeople={state.planPeople}
            generatedAt={new Date()}
            engineSettings={engineSettings}
            retirementBudget={decumulationExpenses}
            perPersonSettings={enginePerPersonSettings}
            bracketOptimizerResult={bracketOptimizerResult}
          />
        </div>
      )}
    </>
  );
}
