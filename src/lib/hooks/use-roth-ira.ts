"use client";

/**
 * The household's Roth IRA view (buildRothIraView) on a paycheck summary's year: the as-of
 * year's, or the Taxes page's pick.
 */
import { trpc } from "@/lib/trpc";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import type { PaycheckSummaryQuery } from "@/lib/hooks/use-household-income-summary";
import { SK_ROTH_IRA_DIRECT_MARGIN } from "@/lib/constants/settings-keys";
import {
  buildRothIraView,
  type RothIraView,
} from "@/lib/pure/contributions/roth-ira";
import { iraMoney } from "@/lib/pure/contributions/roth-ira-summary";
import type { RouterOutputs } from "@/lib/trpc";

type RothIraInputs = RouterOutputs["investments"]["getRothIraInputs"];

export function useRothIra(summary: PaycheckSummaryQuery): {
  isLoading: boolean;
  view: RothIraView | null;
  /** The tax year the view is for (the summary's). */
  taxYear: number | null;
  inputs: RothIraInputs | null;
  /** The household's margin setting (null = the phase-out width). */
  marginSetting: number | null;
  setMarginSetting: (value: number | null) => void;
} {
  const taxYear = summary.data?.taxYear ?? null;
  const inputs = trpc.investments.getRothIraInputs.useQuery(
    { taxYear: taxYear ?? 0 },
    { enabled: taxYear !== null },
  );
  const [marginSetting, setMarginSetting] = usePersistedSetting<number | null>(
    SK_ROTH_IRA_DIRECT_MARGIN,
    null,
  );

  const data = summary.data;
  const view =
    data?.rothIra && data.householdTax && data.householdIncome && inputs.data
      ? buildRothIraView({
          rothIra: data.rothIra,
          wageAgi: data.householdTax.agiBeforeIraDeduction,
          investmentIncome: inputs.data.investmentIncome.estimate,
          preTaxIraByPerson: inputs.data.preTaxIraByPerson,
          pendingConversionByPerson: inputs.data.pendingConversionByPerson,
          otherIraByPerson: data.people.map((r) => ({
            personId: r.person.id,
            ...iraMoney(r.rawContribs),
          })),
          marginOverride: marginSetting,
        })
      : null;
  return {
    isLoading: summary.isLoading || inputs.isLoading,
    view,
    taxYear,
    inputs: inputs.data ?? null,
    marginSetting,
    setMarginSetting,
  };
}
