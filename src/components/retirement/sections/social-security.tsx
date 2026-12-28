/**
 * Social Security settings panel: each person's benefit at full retirement age, what it pays from
 * their start age, and the claiming-age comparison.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import {
  SOCIAL_SECURITY_TIPS,
  SS_TAXABLE_SHARE,
} from "@/lib/config/display-labels/retirement-help";
import {
  SOCIAL_SECURITY_AMOUNT_LABEL,
  socialSecurityPaysText,
} from "@/lib/config/display-labels/retirement-projection";
import { RunBadge } from "../run-badge";
import { InlineEdit } from "@/components/ui/inline-edit";
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils/format";
import { SS_CLAIMING_AGES } from "@/lib/config/social-security";
import { ClaimingAgeExplorer } from "./claiming-age-explorer";
import { monthlyBenefitLabel, monthlyBenefitPatch } from "./helpers";
import { PersonAgeInputs } from "./person-age-inputs";
import type {
  Settings,
  PerPersonSettings,
  UpsertProfilePersonMutation,
  IsEditable,
} from "./types";

type Props = {
  settings: Settings;
  perPersonSettings: PerPersonSettings;
  /** Each person's benefit and start age: their `retirement_profile_people` row. */
  upsertPerson: UpsertProfilePersonMutation;
  isEditable: IsEditable;
  /** Passed to `ClaimingAgeExplorer`'s sweep so it uses the profiles being viewed;
   *  undefined = the active profile. */
  contributionProfileId?: number;
  salaryProfileId?: number;
};

export function SocialSecuritySection({
  settings,
  perPersonSettings,
  upsertPerson,
  isEditable,
  contributionProfileId,
  salaryProfileId,
}: Props) {
  if (settings.profileId == null) return null;
  const profileId = settings.profileId;
  const people = perPersonSettings ?? [];
  const named = people.length > 1;
  const withBenefit = people.filter((p) => Number(p.socialSecurityPia) > 0);

  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Social Security
        </h4>
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm @2xl:grid-cols-4">
        {people.map((p) => (
          <div key={p.personId}>
            <span className="text-muted">
              {named && `${p.name}: `}
              {SOCIAL_SECURITY_AMOUNT_LABEL}
              <HelpTip text={SOCIAL_SECURITY_TIPS.amount} />
            </span>
            <div className="font-medium">
              <InlineEdit
                value={p.socialSecurityPia ?? ""}
                onSave={(v) => {
                  const patch = monthlyBenefitPatch(v);
                  if (patch)
                    upsertPerson.mutate({
                      profileId,
                      personId: p.personId,
                      ...patch,
                    });
                }}
                formatDisplay={monthlyBenefitLabel}
                type="number"
                className="text-sm"
                isEditable={isEditable}
              />
              {p.socialSecurityMonthlyAtStart != null && (
                <span className="text-caption text-faint block">
                  {socialSecurityPaysText(
                    formatCurrency(p.socialSecurityMonthlyAtStart),
                    p.ssStartAge,
                  )}
                </span>
              )}
            </div>
          </div>
        ))}
        <div>
          <span className="text-muted">
            Start Age
            <HelpTip text={SOCIAL_SECURITY_TIPS.startAge} />
          </span>
          <div className="flex items-baseline gap-1 font-medium">
            <PersonAgeInputs
              people={people}
              field="ssStartAge"
              onSave={(personId, ssStartAge) =>
                upsertPerson.mutate({ profileId, personId, ssStartAge })
              }
              {...SS_CLAIMING_AGES}
              labelCls="text-muted font-normal"
              className="text-sm"
              isEditable={isEditable}
            />
          </div>
        </div>
        <div>
          <span className="text-muted">
            Taxable Portion
            <HelpTip text={SOCIAL_SECURITY_TIPS.taxablePortion} />
          </span>
          <div className="text-muted font-medium">{SS_TAXABLE_SHARE}</div>
        </div>
      </div>
      {withBenefit.length > 0 && (
        <div className="mt-3 space-y-2 border-t pt-3">
          {withBenefit.map((p) => (
            <ClaimingAgeExplorer
              key={p.personId}
              personId={p.personId}
              pia={Number(p.socialSecurityPia) * MONTHS_PER_YEAR}
              personName={named ? p.name : null}
              retirementProfileId={profileId}
              contributionProfileId={contributionProfileId}
              salaryProfileId={salaryProfileId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
