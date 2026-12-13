import type { RouterOutputs } from "@/lib/trpc";
import type { simulatedOrBaseline } from "@/lib/pure/retirement/nest-egg-display";
import { Metric } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { FocusLink } from "@/components/ui/focus-link";
import { focusHref } from "@/lib/config/focus-topics";
import { formatCurrency, formatSuccessPercent } from "@/lib/utils/format";
import { SIMULATION_TONE_CLASS } from "@/lib/config/simulation-tones";
import { FIXED_RETURN_PLAN } from "@/lib/config/display-labels";

type PlanVerdict = RouterOutputs["projection"]["readings"]["getPlanVerdict"];

export function NestEggFigure({
  nestEggDisplay,
  yearOf,
  nestEggAge,
}: {
  nestEggDisplay: ReturnType<typeof simulatedOrBaseline>;
  yearOf: (age: number) => number;
  nestEggAge: number;
}) {
  return (
    <>
      {nestEggDisplay.kind === "simulated" ? (
        <>
          <Metric
            value={formatCurrency(nestEggDisplay.median)}
            label={`Nest egg in ${yearOf(nestEggAge)} (today's $, simulated median)`}
          />
          <div className="text-caption text-faint mt-1 leading-tight">
            Range {formatCurrency(nestEggDisplay.low)} –{" "}
            {formatCurrency(nestEggDisplay.high)} · {FIXED_RETURN_PLAN}:{" "}
            {formatCurrency(nestEggDisplay.baseline)}
          </div>
        </>
      ) : (
        <>
          <Metric
            value={formatCurrency(nestEggDisplay.baseline)}
            label={`Nest egg in ${yearOf(nestEggAge)} (today's $, ${FIXED_RETURN_PLAN.toLowerCase()})`}
          />
          {/* The whole card links to /retirement — no nested link. */}
          <div className="text-caption text-faint mt-1 leading-tight">
            Run a simulation on the Retirement page to see the simulated range.
          </div>
        </>
      )}
    </>
  );
}

export function RetirementAccountsBreakdown({
  retPortfolio,
  portfolioTotal,
}: {
  retPortfolio:
    | { preTax: number; taxFree: number; hsa: number; afterTax: number }
    | undefined;
  portfolioTotal: number;
}) {
  return (
    <>
      {retPortfolio && portfolioTotal > 0 && (
        <div className="text-faint ml-3 space-y-0.5 text-xs">
          {retPortfolio.preTax > 0 && (
            <div className="flex justify-between">
              <span>Pre-tax</span>
              <span>{formatCurrency(retPortfolio.preTax)}</span>
            </div>
          )}
          {retPortfolio.taxFree > 0 && (
            <div className="flex justify-between">
              <span>Roth</span>
              <span>{formatCurrency(retPortfolio.taxFree)}</span>
            </div>
          )}
          {retPortfolio.hsa > 0 && (
            <div className="flex justify-between">
              <span>HSA</span>
              <span>{formatCurrency(retPortfolio.hsa)}</span>
            </div>
          )}
          {retPortfolio.afterTax > 0 && (
            <div className="flex justify-between">
              <span>After-tax</span>
              <span>{formatCurrency(retPortfolio.afterTax)}</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function ContributionsRow({
  excludeMatch,
  annualContributions,
  totalWithMatch,
  employerContributions,
}: {
  excludeMatch: boolean;
  annualContributions: number;
  totalWithMatch: number;
  employerContributions: number;
}) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">Contributions</span>
      <span className="text-primary">
        {formatCurrency(excludeMatch ? annualContributions : totalWithMatch)}
        /yr
        {employerContributions > 0 && (
          <span className="text-caption text-faint ml-1">
            {excludeMatch
              ? `(+ ${formatCurrency(employerContributions)} match)`
              : `(${formatCurrency(annualContributions)} + ${formatCurrency(employerContributions)} match)`}
          </span>
        )}
      </span>
    </div>
  );
}

export function TaxRoomRow({ taxAdvSpace }: { taxAdvSpace: number }) {
  return (
    <>
      {taxAdvSpace > 0 && (
        <div className="flex justify-between">
          <span className="text-muted">Tax-advantaged room</span>
          <FocusLink
            focus={{ topic: "contributionElections" }}
            className="text-amber-600 hover:underline"
            title="See contribution elections on Paycheck"
          >
            {formatCurrency(taxAdvSpace)}/yr
          </FocusLink>
        </div>
      )}
    </>
  );
}

/** The plan verdict reading's Simulation half, from the last run cached for these inputs. */
export function SimulatedSuccessRow({ reading }: { reading?: PlanVerdict }) {
  const run =
    reading && "successRate" in reading.simulated ? reading.simulated : null;
  return (
    <>
      {run && (
        <div className="flex justify-between">
          <span className="text-muted">
            Simulated success
            <HelpTip
              text="The share of simulated market outcomes in which your projection doesn't run out of money, from the last Simulation you ran on the Retirement page. Not re-run automatically from the dashboard — visit the Retirement page's Projection Health tab to refresh it."
              learnMoreHref={focusHref({ topic: "planHealth" })}
            />
          </span>
          <FocusLink
            focus={{ topic: "planHealth" }}
            className={`font-medium hover:underline ${SIMULATION_TONE_CLASS[run.tone].cardText}`}
          >
            {formatSuccessPercent(run.successRate)}
          </FocusLink>
        </div>
      )}
    </>
  );
}

/** The plan verdict reading's Projection half; none until the reading is in. */
export function DurationRow({
  endAge,
  reading,
}: {
  endAge: number;
  reading?: PlanVerdict;
}) {
  if (!reading || !("holds" in reading.baseline)) return null;
  const { failure } = reading.baseline;
  return (
    <div className="flex justify-between">
      <span className="text-muted">Duration</span>
      {!failure ? (
        <span className="font-medium text-green-600">Lasts to {endAge}+</span>
      ) : (
        <FocusLink
          focus={{ topic: "projectionYear", year: failure.year }}
          className="font-medium text-red-600 hover:underline"
        >
          {failure.reason === "depleted"
            ? `Runs out ${failure.year}`
            : `Falls short ${failure.year}`}
        </FocusLink>
      )}
    </div>
  );
}
