/** The Projection's contributions table: each contribution spec, and each
 *  active account no contribution pays. */
import { moneyParent } from "@/lib/config/account-types";
import { returnSpouses } from "@/lib/config/filing-status";
import { taxTypeLabel, withHsaCoverage } from "@/lib/config/display-labels";
import { portfolioTaxTypeOf } from "@/lib/config/tax-treatment-buckets";
import { buildContributionDisplaySpecs } from "@/lib/pure/contributions/display-specs";
import { accountsWithoutContributions } from "@/lib/pure/contributions/accounts-without-contributions";
import { limitCoverage } from "@/lib/pure/contributions/limit-coverage";
import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";
import {
  contributionGrowth,
  firstYearLimitsStatus,
  specOwners,
} from "@/lib/pure/engine";
import type { prepareProjectionRun } from "@/server/services/projection/projection-run";

type Run = Awaited<ReturnType<typeof prepareProjectionRun>>;
/** A built payload (not null), notConfigured or ready. */
type Payload = NonNullable<Run["payload"]>;

/** Per-account contribution specs used for projection, each with its
 *  parent category, account display name and the owners of the parts it
 *  pays (`specOwners`: none for a joint part, null when unsettled). */
export function projectionContributionSpecs(
  payload: Payload,
  nameMap: Map<number, string>,
) {
  const {
    activeContribs: activeContributions,
    people,
    activeJobs,
    jobSalaries,
    perfCategoryMap: parentByAccountId,
    perfAccountMap: accountById,
    accountBreakdownByCategory,
    baseEngineInput,
    limits,
  } = payload;
  const owners = specOwners(
    baseEngineInput.individualAccounts,
    baseEngineInput,
  );
  const { people: capPeople } = baseEngineInput.irsLimitCaps;
  const filingStatus = firstYearLimitsStatus(baseEngineInput);
  const spouses = returnSpouses(filingStatus, capPeople);
  const coverageRows = baseEngineInput.contributionSpecs.map((s) => ({
    personId: s.personId ?? null,
    accountType: s.category,
    hsaCoverageType: s.hsaCoverageType ?? null,
  }));
  return buildContributionDisplaySpecs(
    activeContributions,
    people,
    activeJobs,
    jobSalaries,
    limits,
  ).map(({ id, personId, ...rest }) => {
    // parentCategory from the linked performance account, looked up by the row's
    // stable id (personId/ownerName are null for every joint row).
    const contribution = activeContributions.find((c) => c.id === id);
    // As the cap pass reads it: the engine's specs and filing status.
    const coverage = limitCoverage(
      rest.category,
      filingStatus,
      coverageRows,
      spouses,
    );
    const parentCategory =
      contribution?.parentCategory ??
      (contribution?.performanceAccountId
        ? parentByAccountId.get(contribution.performanceAccountId)
        : undefined);
    // Match to portfolio account display name using same cascade as engine
    const matchTaxType =
      portfolioTaxTypeOf(rest.taxTreatment) ?? rest.taxTreatment;
    const categoryAccounts = accountBreakdownByCategory[rest.category] ?? [];
    const exactOwner = (a: { ownerPersonId?: number; ownerName?: string }) =>
      a.ownerPersonId != null && personId != null
        ? a.ownerPersonId === personId
        : a.ownerName === rest.ownerName;
    const noOwner = (a: { ownerPersonId?: number; ownerName?: string }) =>
      a.ownerPersonId === undefined && a.ownerName === undefined;
    // No stored parent is Retirement money (moneyParent), not a wildcard.
    const sameParent = (a: (typeof categoryAccounts)[number]) =>
      moneyParent(a.parentCategory) === moneyParent(parentCategory);
    const matchedAccount =
      categoryAccounts.find(
        (a) => exactOwner(a) && a.taxType === matchTaxType && sameParent(a),
      ) ??
      categoryAccounts.find(
        (a) => noOwner(a) && a.taxType === matchTaxType && sameParent(a),
      ) ??
      categoryAccounts.find((a) => exactOwner(a) && sameParent(a)) ??
      categoryAccounts.find(
        (a) => (exactOwner(a) || noOwner(a)) && sameParent(a),
      );
    // Fallback: the linked performance account's display name via the shared
    // precedence rule (portfolio-labels.ts), so this row's own owner (personId)
    // wins over a joint master's ownershipType.
    const linkedAccount = contribution?.performanceAccountId
      ? accountById.get(contribution.performanceAccountId)
      : undefined;
    const linkedName = linkedAccount
      ? portfolioAccountLabel(linkedAccount, linkedAccount, personId, nameMap)
      : undefined;
    return {
      ...rest,
      personId,
      accountOwnerPersonIds: owners.get(id),
      parentCategory,
      // Prefer the linked account's name, fall back to portfolio match name
      accountDisplayName: linkedName ?? matchedAccount?.name,
      // The accounts the row pays: its linked one, else its named match's.
      performanceAccountIds: linkedAccount
        ? [linkedAccount.id]
        : (matchedAccount?.performanceAccountIds ?? []),
      // Its tax type, with the row's stored coverage and the coverage its cap is sized at.
      taxTypeText: withHsaCoverage(
        taxTypeLabel(matchTaxType),
        coverage.matters ? (contribution?.hsaCoverageType ?? null) : null,
        coverage.matters ? coverage.limitFor(personId) : null,
      ),
      // What the engine grows the row's yearly amount with (its account's scaling).
      growth: contributionGrowth({
        ...rest,
        contributionScaling: linkedAccount?.contributionScaling,
      }),
    };
  });
}

/** The contribution specs, and the active accounts none of them pays,
 *  each listed whole. */
export function projectionContributions(
  payload: Payload,
  nameMap: Map<number, string>,
) {
  const contributionSpecs = projectionContributionSpecs(payload, nameMap);
  return {
    contributionSpecs,
    accountsWithoutContributions: accountsWithoutContributions(
      payload.perfAccountMap.values(),
      contributionSpecs,
      payload.accountBreakdownByCategory,
      nameMap,
    ),
  };
}
