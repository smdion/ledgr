/**
 * Social Security settings panel. The upsertSettings mutation passes
 * through as a prop so the parent keeps owning the optimistic-update glue.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { RunBadge } from "../run-badge";
import { InlineEdit } from "@/components/ui/inline-edit";
import { formatCurrency } from "@/lib/utils/format";
import { parseAnnualPia, SS_CLAIMING_AGES } from "@/lib/config/social-security";
import { ClaimingAgeExplorer } from "./claiming-age-explorer";
import { monthlyBenefitLabel } from "./helpers";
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
  /** Each person's benefit, PIA and start age: their `retirement_profile_people` row. */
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

  const peopleWithPia: {
    personId: number;
    name: string | null;
    pia: number;
  }[] =
    perPersonSettings && perPersonSettings.length > 1
      ? perPersonSettings.flatMap((ps) => {
          const pia = parseAnnualPia(ps.socialSecurityPia);
          return pia != null
            ? [{ personId: ps.personId, name: ps.name, pia }]
            : [];
        })
      : (() => {
          const pia = parseAnnualPia(perPersonSettings?.[0]?.socialSecurityPia);
          // The person the fields above write; settings.personId with no list.
          const personId =
            perPersonSettings?.[0]?.personId ?? settings.personId;
          return pia != null ? [{ personId, name: null, pia }] : [];
        })();

  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Social Security
        </h4>
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">
        {perPersonSettings && perPersonSettings.length > 1 ? (
          perPersonSettings.map((ps) => (
            <div key={ps.personId}>
              <span className="text-muted">
                {ps.name}&apos;s Benefit
                <HelpTip text="Estimated benefit in today's dollars (find yours at ssa.gov). It grows with your Inflation rate each year, as Social Security's cost-of-living adjustment." />
              </span>
              <div className="font-medium">
                <InlineEdit
                  value={ps.socialSecurityMonthly ?? ""}
                  onSave={(v) => {
                    const parsed = parseFloat(v);
                    if (isNaN(parsed) || parsed < 0) return;
                    upsertPerson.mutate({
                      profileId,
                      personId: ps.personId,
                      socialSecurityMonthly: String(parsed),
                    });
                  }}
                  formatDisplay={monthlyBenefitLabel}
                  parseInput={(v) => v.replace(/[^0-9.]/g, "")}
                  type="number"
                  className="text-sm"
                  isEditable={isEditable}
                />
                {ps.socialSecurityMonthly != null && (
                  <span className="text-caption text-faint">
                    {formatCurrency(Number(ps.socialSecurityMonthly) * 12)}
                    /yr
                  </span>
                )}
              </div>
              <div className="mt-1">
                <span className="text-muted">
                  {ps.name}&apos;s PIA (optional)
                  <HelpTip text="Primary Insurance Amount — the benefit at Full Retirement Age, from your SSA statement. Entering it lets the app adjust for early/delayed claiming and compare claiming ages below. Leave blank to keep using the flat Monthly Benefit above unadjusted." />
                </span>
                <div className="font-medium">
                  <InlineEdit
                    value={ps.socialSecurityPia ?? ""}
                    onSave={(v) => {
                      if (v === "") {
                        upsertPerson.mutate({
                          profileId,
                          personId: ps.personId,
                          socialSecurityPia: null,
                        });
                        return;
                      }
                      const parsed = parseFloat(v);
                      if (isNaN(parsed) || parsed <= 0) return;
                      upsertPerson.mutate({
                        profileId,
                        personId: ps.personId,
                        socialSecurityPia: String(parsed),
                      });
                    }}
                    formatDisplay={(v) =>
                      parseAnnualPia(v) != null
                        ? `${formatCurrency(Number(v))}/mo`
                        : "Not set"
                    }
                    parseInput={(v) => v.replace(/[^0-9.]/g, "")}
                    type="number"
                    className="text-sm"
                    isEditable={isEditable}
                  />
                </div>
              </div>
            </div>
          ))
        ) : (
          <div>
            <span className="text-muted">
              Monthly Benefit
              <HelpTip text="Estimated benefit in today's dollars (find yours at ssa.gov). It grows with your Inflation rate each year, as Social Security's cost-of-living adjustment." />
            </span>
            <div className="font-medium">
              <InlineEdit
                value={settings.socialSecurityMonthly ?? ""}
                onSave={(v) => {
                  const parsed = parseFloat(v);
                  if (isNaN(parsed) || parsed < 0) return;
                  upsertPerson.mutate({
                    profileId,
                    personId: settings.personId,
                    socialSecurityMonthly: String(parsed),
                  });
                }}
                formatDisplay={monthlyBenefitLabel}
                parseInput={(v) => v.replace(/[^0-9.]/g, "")}
                type="number"
                className="text-sm"
                isEditable={isEditable}
              />
              {settings.socialSecurityMonthly != null && (
                <span className="text-caption text-faint">
                  {formatCurrency(Number(settings.socialSecurityMonthly) * 12)}
                  /yr
                </span>
              )}
            </div>
          </div>
        )}
        {(!perPersonSettings || perPersonSettings.length <= 1) && (
          <div>
            <span className="text-muted">
              PIA (optional)
              <HelpTip text="Primary Insurance Amount — the benefit at Full Retirement Age, from your SSA statement. Entering it lets the app adjust for early/delayed claiming and compare claiming ages below. Leave blank to keep using the flat Monthly Benefit above unadjusted." />
            </span>
            <div className="font-medium">
              <InlineEdit
                value={perPersonSettings?.[0]?.socialSecurityPia ?? ""}
                onSave={(v) => {
                  if (v === "") {
                    upsertPerson.mutate({
                      profileId,
                      personId: settings.personId,
                      socialSecurityPia: null,
                    });
                    return;
                  }
                  const parsed = parseFloat(v);
                  if (isNaN(parsed) || parsed <= 0) return;
                  upsertPerson.mutate({
                    profileId,
                    personId: settings.personId,
                    socialSecurityPia: String(parsed),
                  });
                }}
                formatDisplay={(v) =>
                  parseAnnualPia(v) != null
                    ? `${formatCurrency(Number(v))}/mo`
                    : "Not set"
                }
                parseInput={(v) => v.replace(/[^0-9.]/g, "")}
                type="number"
                className="text-sm"
                isEditable={isEditable}
              />
            </div>
          </div>
        )}
        <div>
          <span className="text-muted">
            Start Age
            <HelpTip text="62 = earliest (reduced), 67 = full, 70 = max (+8%/yr for delay)." />
          </span>
          <div className="flex items-baseline gap-1 font-medium">
            <PersonAgeInputs
              people={
                perPersonSettings?.length
                  ? perPersonSettings
                  : [{ ...settings, name: "" }]
              }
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
            <HelpTip text="Percentage subject to federal tax. Most retirees with other income hit the 85% threshold." />
          </span>
          <div className="text-muted font-medium">~85%</div>
        </div>
      </div>
      {peopleWithPia.length > 0 && (
        <div className="mt-3 space-y-2 border-t pt-3">
          {peopleWithPia.map((p) => (
            <ClaimingAgeExplorer
              key={p.personId}
              personId={p.personId}
              pia={p.pia}
              personName={p.name}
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
