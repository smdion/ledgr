/** The print buttons, the report gate and the advisor report's root. The buttons show disabled while the engine loads, so the page below stays put. */
import type { ProjectionState } from "../projection-table-types";
import { ReportRoot } from "../report/report-root";
import { reportCoastFire } from "../report/report-coast-fire";
import { ReportGateModal } from "../report/report-gate-modal";
import type { useProjectionReport } from "./use-projection-report";

export function ReportControls({
  state,
  people,
  report,
}: {
  state: ProjectionState;
  people: { id: number; name: string }[] | undefined;
  report: ReturnType<typeof useProjectionReport>;
}) {
  const {
    result,
    isRerunning,
    runMonteCarlo,
    mcQuery,
    deflate,
    enginePeople,
    engineSettings,
    enginePerPersonSettings,
    bracketOptimizerResult,
  } = state;
  const {
    reportMode,
    gateFailure,
    setGateFailure,
    handlePrint,
    handlePrintAdvisor,
  } = report;
  return (
    <>
      {(result || state.engineQuery.isLoading) && (
        <div className="text-caption flex items-center gap-3 print:hidden">
          <button
            type="button"
            disabled={!result}
            onClick={() => handlePrint("basic")}
            className="text-muted hover:text-secondary underline"
          >
            Print Chart &amp; Table
          </button>
          <button
            type="button"
            disabled={!result}
            onClick={handlePrintAdvisor}
            className="text-muted hover:text-secondary underline"
          >
            Print Full Report
          </button>
        </div>
      )}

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
            peopleNames={(people ?? enginePeople ?? []).map((p) => p.name)}
            generatedAt={new Date()}
            engineSettings={engineSettings}
            perPersonSettings={enginePerPersonSettings}
            bracketOptimizerResult={bracketOptimizerResult}
          />
        </div>
      )}
    </>
  );
}
