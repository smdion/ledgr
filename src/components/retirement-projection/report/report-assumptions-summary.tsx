/** The printed report's assumptions, read from `projection.computeProjection`'s `engineSettings`. */
import { annualRaiseLabel } from "@/lib/pure/household/raise-rates";
import { fiTargetText, filingStatusLabel } from "@/lib/config/display-labels";
import { WITHDRAWALS_START_LABEL } from "@/lib/config/display-labels/withdrawal";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/glide-path-names";
import {
  GROWTH_CHOICE_NAME,
  growthRateText,
} from "@/lib/config/display-labels/growth-choice";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import {
  RAISE_WORDS,
  SOCIAL_SECURITY_AMOUNT_LABEL,
  SOCIAL_SECURITY_NOT_ENTERED,
  socialSecurityPaysText,
  spendingRaiseText,
} from "@/lib/config/display-labels/retirement-projection";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { MAX_BROKERAGE_RAMP_YEARS } from "@/lib/constants";
import { WITHDRAWAL_STRATEGY_CONFIG } from "@/lib/config/withdrawal-strategies";
import { runningStrategyKey } from "@/lib/config/stored-withdrawal-strategy";
import { formatParamValue } from "@/lib/config/param-value-format";
import type {
  PerPersonSettings,
  Settings,
} from "@/components/retirement/sections/types";

/** A settings number: decimal columns arrive as strings, the rest as numbers. */
type NumLike = number | string;

/** The `settings` computeProjection returns; any field but the FI rate may be missing. */
export type ReportEngineSettings = Partial<Settings> & Pick<Settings, "fiRate">;

/** `null`/`undefined` → `undefined`; otherwise coerce to a real number. */
function num(v: NumLike | null | undefined): number | undefined {
  if (v == null) return undefined;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

type ReportPerPersonSettings = NonNullable<PerPersonSettings>;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-0.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3 break-inside-avoid">
      <div className="text-faint mb-1 text-xs font-semibold tracking-wide uppercase">
        {title}
      </div>
      {children}
    </div>
  );
}

export function ReportAssumptionsSummary({
  settings,
  retirementBudget,
  growth,
  fiSpending,
  perPersonSettings,
  rmdExcessYears = 0,
  irmaaCappedRothYears = 0,
}: {
  settings: ReportEngineSettings | undefined;
  /** A year's Retirement budget as the projection ran it, in today's dollars. */
  retirementBudget: number | null;
  /** The profile's growth choice, and the yearly rate the plan grew at in its first year and each
   *  later one; undefined until its row loads. */
  growth?: {
    choice: GlidePathKey;
    first: { year: number; rate: number };
    later: { year: number; rate: number }[];
  };
  /** The profile's FI target spending; undefined until its row loads. */
  fiSpending?: FiSpendingMode;
  /** Per-person retirement settings: each person's raise and Social Security. Undefined until
   *  loaded. */
  perPersonSettings?: ReportPerPersonSettings;
  /** Years where RMD forced out more than the strategy needed, reinvested into brokerage;
   *  a plan-level count only. 0 = don't show the note. */
  rmdExcessYears?: number;
  /** Years where a Roth conversion was reduced to stay under an IRMAA threshold
   *  (`irmaaAwareRothConversions`). 0 = don't show. */
  irmaaCappedRothYears?: number;
}) {
  if (!settings) return null;
  const stored = settings.withdrawalStrategy;
  const strategyCfg =
    stored === undefined
      ? undefined
      : WITHDRAWAL_STRATEGY_CONFIG[runningStrategyKey(stored)];
  const strategyLabel = strategyCfg?.label ?? "—";
  // The strategy's own params, read-only, each from its column (strategy-params.tsx edits them).
  const strategyParamRows = (strategyCfg?.paramFields ?? [])
    .map((f) => {
      const stored = settings[f.column];
      if (f.type === "boolean") {
        const on = stored == null ? f.default === true : stored === true;
        // Only the Social Security switch is shown, as a sentence.
        if (f.key !== "ssInAmount") return null;
        return (
          <Row
            key={f.key}
            label="Social Security"
            value={
              on
                ? "comes out of the strategy's amount"
                : "on top of the withdrawal"
            }
          />
        );
      }
      const v = num(stored as NumLike | null | undefined);
      if (v == null) return null;
      return <Row key={f.key} label={f.label} value={formatParamValue(f, v)} />;
    })
    .filter((row): row is React.ReactElement => row != null);

  const retirementAge = num(settings.retirementAge);
  const endAge = num(settings.endAge);
  const retirementYear = num(settings.retirementYear);
  const annualInflation = num(settings.annualInflation);
  const spendingRaise = num(settings.spendingRaise);
  const salaryAnnualIncrease = num(settings.salaryAnnualIncrease);
  const brokerageContributionIncrease = num(
    settings.brokerageContributionIncrease,
  );
  const salaryCap = num(settings.salaryCap);
  const rothConversionTarget = num(settings.rothConversionTarget);

  return (
    <div className="mt-6 break-before-page border-t pt-4">
      <h2 className="mb-2 text-lg font-semibold">Behind the Scenes</h2>
      <p className="text-muted mb-3 text-xs">
        The assumptions behind this projection. Change them on Profiles →
        Retirement, or on Brokerage for the brokerage contribution increase.
      </p>

      <Section title="Timeline">
        <Row
          label={WITHDRAWALS_START_LABEL}
          value={retirementYear != null ? String(retirementYear) : "—"}
        />
        <Row
          label="Projection through"
          value={
            retirementYear != null && retirementAge != null && endAge != null
              ? String(retirementYear + endAge - retirementAge)
              : "—"
          }
        />
        {settings.filingStatus && (
          <Row
            label="Tax filing status in retirement"
            value={filingStatusLabel(settings.filingStatus)}
          />
        )}
      </Section>

      <Section title="Growth Assumptions">
        {growth && (
          <>
            <Row
              label={GROWTH_CHOICE_NAME}
              value={SIMULATION_PRESET_LABELS[growth.choice]}
            />
            <Row
              label="Growth rate"
              value={growthRateText(growth.first, growth.later)}
            />
          </>
        )}
        <Row
          label="Inflation"
          value={
            annualInflation != null ? formatPercent(annualInflation, 1) : "—"
          }
        />
        <Row
          label={RAISE_WORDS.spending}
          value={spendingRaiseText(spendingRaise ?? null)}
        />
        <Row
          label="Annual raise assumption"
          value={annualRaiseLabel(
            salaryAnnualIncrease ?? null,
            perPersonSettings,
          )}
        />
        {salaryCap != null && (
          <Row
            label="Salary Cap"
            value={`${formatCurrency(salaryCap)} in today's dollars`}
          />
        )}
        {brokerageContributionIncrease != null &&
          brokerageContributionIncrease > 0 && (
            <Row
              label="Brokerage contribution increase"
              value={`${formatCurrency(brokerageContributionIncrease)}/yr (first ${MAX_BROKERAGE_RAMP_YEARS} years)`}
            />
          )}
      </Section>

      <Section title="Withdrawal Strategy">
        <Row
          label="Retirement budget"
          value={
            retirementBudget === null
              ? "—"
              : `${formatCurrency(retirementBudget)}/yr in today's dollars`
          }
        />
        <Row label="Strategy" value={strategyLabel} />
        {strategyParamRows}
        <Row label="FI rate" value={formatPercent(settings.fiRate, 1)} />
        <p className="text-faint mt-0.5 text-xs">
          {strategyLabel} doesn&apos;t spend based on this rate — no withdrawal
          strategy does. {fiTargetText(fiSpending)}
        </p>
        {settings.enableRothConversions && (
          <Row
            label="Roth conversions"
            value={
              rothConversionTarget != null
                ? `Enabled, target bracket ${formatPercent(rothConversionTarget, 0)}`
                : "Enabled"
            }
          />
        )}
      </Section>

      {perPersonSettings && (
        <Section title="Social Security">
          {perPersonSettings.map((p) => (
            <Row
              key={p.personId}
              label={
                perPersonSettings.length > 1
                  ? `${p.name}: ${SOCIAL_SECURITY_AMOUNT_LABEL}`
                  : SOCIAL_SECURITY_AMOUNT_LABEL
              }
              value={
                p.socialSecurityMonthlyAtStart == null
                  ? SOCIAL_SECURITY_NOT_ENTERED
                  : `${formatCurrency(Number(p.socialSecurityPia))}. ${socialSecurityPaysText(
                      formatCurrency(p.socialSecurityMonthlyAtStart),
                      p.ssStartAge,
                    )}`
              }
            />
          ))}
        </Section>
      )}

      <Section title="Healthcare & Medicare">
        <Row
          label="Medicare surcharge"
          value={
            settings.irmaaOnTopOfBudget
              ? "On top of the budget"
              : "In the budget"
          }
        />
      </Section>

      {rmdExcessYears > 0 && (
        <p className="text-faint mt-2 text-xs">
          Note: {rmdExcessYears} year{rmdExcessYears === 1 ? "" : "s"} in this
          projection {rmdExcessYears === 1 ? "has" : "have"} required
          withdrawals exceeding this projection&apos;s stated spending need —
          {settings.rmdExcessHandling === "spend"
            ? " the excess is treated as spent, not reinvested."
            : " the excess is reinvested into a taxable brokerage account."}{" "}
          See the Retirement page for year-by-year detail.
        </p>
      )}

      {irmaaCappedRothYears > 0 && (
        <p className="text-faint mt-2 text-xs">
          Note: {irmaaCappedRothYears} year
          {irmaaCappedRothYears === 1 ? "" : "s"} in this projection{" "}
          {irmaaCappedRothYears === 1 ? "had a" : "had"} Roth conversion
          {irmaaCappedRothYears === 1 ? "" : "s"} capped to stay below the next
          Medicare surcharge threshold — converting more would have crossed a
          surcharge cliff. The Roth &amp; conversions page flags the affected
          years.
        </p>
      )}
    </div>
  );
}
