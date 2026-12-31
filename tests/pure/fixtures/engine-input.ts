/** Engine tests write their starting money as tax buckets and per-category
 *  balances; the engine takes it once, as account parts. */
import type {
  AccountBalances,
  IndividualAccountInput,
  TaxBuckets,
} from "@/lib/pure/accounts/account-balances.types";
import type {
  AccumulationDefaults,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { primaryPerson } from "@/lib/pure/engine/input-validation";
import { syntheticOpeningParts } from "@/lib/pure/engine/opening-parts";
import { seedBrokerageBasis } from "@/lib/pure/engine/brokerage-basis";
import { accountIdKeyOf, isHeldPart } from "@/lib/pure/accounts/account-part";
import {
  isRetirementMoney,
  type AccountCategory,
  type ParentCategory,
} from "@/lib/config/account-types";
import { PERF_CATEGORY_RETIREMENT } from "@/lib/config/display-labels";
import { fixturePaychecks } from "./fixture-paychecks";
import { savingSpecs, totalPayOf } from "./saving-specs";

/** Starting money as fixtures write it: the tax buckets and the
 *  per-category balances, with accounts optional. */
type StartingMoney = {
  startingBalances: TaxBuckets;
  startingAccountBalances: AccountBalances;
  individualAccounts?: IndividualAccountInput[];
  /** With no held account, whose money each category's synthetic parts
   *  hold (default Retirement): a goal fixture's brokerage is Portfolio's. */
  syntheticParents?: Partial<Record<AccountCategory, ParentCategory>>;
};

/**
 * A fixture account as the payload gives it: a held part with neither id
 * takes a performance account id from its name, category and parent, so an
 * account's tax and owner parts stay one account and its same-named accounts
 * of other categories or parents stay apart.
 */
export function withAccountId<T extends IndividualAccountInput>(ia: T): T {
  if (!isHeldPart(ia) || ia.performanceAccountId != null) return ia;
  if (ia.portfolioAccountId != null) return ia;
  return { ...ia, performanceAccountId: fixtureAccountId(ia) };
}

/** `withAccountId` over a fixture's accounts. */
export function withAccountIds<T extends IndividualAccountInput>(
  parts: T[],
): T[] {
  return parts.map(withAccountId);
}

/** A fixture account's performance account id: one per (name, category,
 *  parent), above the ids tests write by hand. Retirement money (Retirement
 *  or no parent) hashes as (name, category); owners never enter the hash. */
function fixtureAccountId(
  ia: Pick<IndividualAccountInput, "name" | "category" | "parentCategory">,
) {
  const parent = isRetirementMoney(ia.parentCategory)
    ? ""
    : `::${ia.parentCategory}`;
  let hash = 0;
  for (const ch of `${ia.name}::${ia.category}${parent}`)
    hash = (hash * 31 + ch.charCodeAt(0)) % 1_000_000;
  return 1_000_000 + hash;
}

/** The accumulation defaults as fixtures write them: `accountSplits` is how the rate's saving is
 *  shared over the account types, for `withSavingSpecs`. The engine never sees it. */
export type FixtureDefaults = AccumulationDefaults & {
  accountSplits?: Partial<Record<AccountCategory, number>>;
};

/** The primary person's Social Security as fixtures may write it: a year's amount and the claiming
 *  age, instead of their entry. */
export type OneBenefit = { socialSecurityAnnual: number; ssStartAge: number };

/** One earner's pay as fixtures may write it, instead of `salaryByPerson`: person 1's unless it
 *  names whose. The raise is also that of an earner `salaryGrowthRateByPerson` leaves out. */
export type OneSalary = {
  currentSalary: number;
  salaryPersonId?: number;
  salaryGrowthRate: number | null;
  salaryOverrides: { year: number; value: number; notes?: string }[];
};

type PayFields = "salaryByPerson" | "salaryGrowthRateByPerson";

/** An engine input as fixtures write it. With `socialSecurityEntries`, the one benefit isn't read,
 *  and with `salaryByPerson`, the one salary and its changes aren't. */
export type FixtureInput = Omit<
  ProjectionInput,
  | "individualAccounts"
  | "accumulationDefaults"
  | "socialSecurityEntries"
  | PayFields
> &
  StartingMoney & {
    accumulationDefaults: FixtureDefaults;
    socialSecurityEntries?: SocialSecurityEntries;
  } & Partial<OneBenefit> &
  Partial<Pick<ProjectionInput, PayFields>> &
  Partial<OneSalary>;

type SocialSecurityEntries = ProjectionInput["socialSecurityEntries"];

/** The primary person's entry, claiming `annualAmount` a year at `startAge`. */
export function primaryBenefit(
  input: Pick<ProjectionInput, "people" | "primaryPersonId">,
  annualAmount: number,
  startAge: number,
): SocialSecurityEntries {
  const { personId, birthYear } = primaryPerson(input);
  const personName = `Person ${personId}`;
  return [{ personId, personName, annualAmount, startAge, birthYear }];
}

/** A fixture's Social Security as the payload gives it: its entries, else the one benefit as the
 *  primary person's. */
function withSocialSecurity<T extends object>(given: T) {
  const input: Partial<FixtureInput> = given;
  const { socialSecurityAnnual, ssStartAge, ...rest } = input;
  if (rest.socialSecurityEntries || !rest.people) return rest;
  return {
    ...rest,
    socialSecurityEntries:
      socialSecurityAnnual === undefined || ssStartAge === undefined
        ? []
        : primaryBenefit(
            { people: rest.people, primaryPersonId: rest.primaryPersonId },
            socialSecurityAnnual,
            ssStartAge,
          ),
  };
}

/** Whose the pay is when a fixture's one salary names no one. */
const SOLE_EARNER = 1;

/** A fixture's pay as the payload gives it: each earner's own, with their raise and changes. */
function withPay<T extends object>(given: T) {
  const input: Partial<FixtureInput> = given;
  const {
    currentSalary,
    salaryPersonId = SOLE_EARNER,
    salaryGrowthRate = null,
    salaryOverrides,
    ...rest
  } = input;
  const own = rest.salaryByPerson;
  if (own === undefined && currentSalary === undefined) return rest;
  const salaryByPerson = own ?? { [salaryPersonId]: currentSalary ?? 0 };
  return {
    ...rest,
    salaryByPerson,
    salaryGrowthRateByPerson: {
      ...Object.fromEntries(
        Object.keys(salaryByPerson).map((id) => [id, salaryGrowthRate]),
      ),
      ...rest.salaryGrowthRateByPerson,
    },
    ...(own || !salaryOverrides
      ? {}
      : {
          perPersonSalaryOverrides: salaryOverrides.map(({ year, value }) => ({
            personId: salaryPersonId,
            year,
            value,
          })),
        }),
  };
}

/** A paid fixture's paychecks, as the payload always gives them: a working year's take-home is read
 *  from them, so one written without any would bring home nothing. */
function withPaychecks<T extends object>(given: T): T {
  const input: Partial<ProjectionInput> = given;
  const { salaryByPerson, asOfDate, decumulationDefaults } = input;
  if (input.paychecks || !decumulationDefaults || !asOfDate) return given;
  // No pay, no paychecks.
  if (!salaryByPerson || totalPayOf(salaryByPerson) === 0) return given;
  return {
    ...given,
    paychecks: fixturePaychecks({
      asOfDate,
      decumulationDefaults,
      salaryByPerson,
      contributionSpecs: input.contributionSpecs,
      filingStatus: input.filingStatus,
    }),
  };
}

/** A paid fixture's contributions: its own, else the ones its saving rate stands for, since a plan
 *  saves only what is entered. One that means to save nothing says `contributionSpecs: []`. */
function withSavingSpecs<T extends object>(
  given: T,
  held: readonly IndividualAccountInput[] | null,
  syntheticParents: StartingMoney["syntheticParents"],
): T {
  const input: Partial<FixtureInput> = given;
  if (!input.accumulationDefaults) return given;
  const { employerMatchRateByCategory } = input;
  const { accountSplits, ...accumulationDefaults } = input.accumulationDefaults;
  const rest = { ...given, accumulationDefaults };
  if (input.contributionSpecs || !accumulationDefaults.contributionRate)
    return rest;
  const { salaryByPerson } = input;
  if (!salaryByPerson || !employerMatchRateByCategory) return rest;
  if (totalPayOf(salaryByPerson) === 0) return rest;
  if (!accountSplits)
    throw new Error("A fixture that saves by a rate names its accountSplits");
  return {
    ...rest,
    contributionSpecs: savingSpecs(
      {
        accumulationDefaults,
        splits: accountSplits,
        employerMatchRateByCategory,
        salaryByPerson,
        baseYearContributions: input.baseYearContributions,
        baseYearEmployerMatch: input.baseYearEmployerMatch,
      },
      held,
      held ? undefined : syntheticParents,
    ),
  };
}

/**
 * The engine input for a fixture. With a held account, the accounts are the
 * starting money, and a brokerage part with no basis of its own takes its
 * share of the fixture's basis by balance. Without, synthetic parts hold the
 * per-category balances.
 */
export function engineInput(fixture: FixtureInput): ProjectionInput;
export function engineInput<T extends StartingMoney>(
  fixture: T,
): Omit<
  T,
  | keyof StartingMoney
  | keyof OneBenefit
  | keyof OneSalary
  | "socialSecurityEntries"
  | PayFields
> &
  Pick<ProjectionInput, "socialSecurityEntries" | PayFields> & {
    individualAccounts: IndividualAccountInput[];
  };
export function engineInput(fixture: StartingMoney) {
  const {
    startingBalances,
    startingAccountBalances,
    individualAccounts,
    syntheticParents,
    ...given
  } = fixture;
  const parts = withAccountIds(individualAccounts ?? []);
  const holds = parts.some(isHeldPart);
  const rest = withPaychecks(
    withSavingSpecs(
      withPay(withSocialSecurity(given)),
      holds ? parts : null,
      syntheticParents,
    ),
  );
  // Parts that are all synthetic are already the starting money (an engine
  // input passed back through a fixture builder): kept as given.
  if (
    individualAccounts?.length &&
    individualAccounts.every((ia) => ia.origin === "synthetic")
  )
    return { ...rest, individualAccounts };
  if (!holds)
    return {
      ...rest,
      individualAccounts: syntheticOpeningParts(
        startingAccountBalances,
        (category) => syntheticParents?.[category] ?? PERF_CATEGORY_RETIREMENT,
      ),
    };
  const basis = seedBrokerageBasis(
    parts,
    accountIdKeyOf,
    startingBalances.afterTaxBasis,
  );
  return {
    ...rest,
    individualAccounts: parts.map((ia) => {
      const shared = basis.get(accountIdKeyOf(ia));
      return ia.startingBasis == null && shared != null
        ? { ...ia, startingBasis: shared }
        : ia;
    }),
  };
}
