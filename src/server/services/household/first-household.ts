/** First-time setup's one save: everything the wizard asked, stored in one transaction, so a save
 *  that fails stores nothing and can be sent again. */
import { z } from "zod/v4";
import { asc } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { returnFilingStatusSchema } from "@/lib/config/filing-status.schema";
import { SK_TAX_FILING_STATUS } from "@/lib/constants/settings-keys";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import { salaryEntryWriteSchema } from "@/lib/db/shapes/salary-entry-write";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { w4BoxSetting } from "@/lib/pure/tax/filing-status";
import { PORTFOLIO_TAX_TYPE_VALUES } from "@/lib/config/enum-values";
import { taxTypesHeldBy } from "@/lib/config/tax-treatment-buckets";
import type { CalendarDate } from "@/lib/utils/calendar-date";
import { calendarYear } from "@/lib/utils/date";
import { zInt4, zNonNegativeDecimal } from "@/lib/utils/zod-fields";
import { insertPortfolioSnapshot } from "@/server/services/net-worth/snapshot-write";
import {
  createPerformanceAccount,
  performanceAccountInput,
} from "@/server/services/performance/create-account";
import { lockOpenYears } from "@/server/services/performance/year-records";
import { lockedRow } from "@/server/data/lock-row";
import { lockPeopleRows } from "@/server/data/people";
import { onboardingWizardDone } from "@/server/data/first-run";
import { listAppSettings, writeAppSetting } from "@/server/data/settings";
import {
  createPerson,
  personInput,
} from "@/server/services/household/create-person";
import {
  checkedSalaryEntries,
  mergeSalaryEntries,
} from "@/server/services/profiles/salary-entry-writes";
import {
  retirementSettingsInput,
  upsertRetirementSettings,
} from "@/server/services/profiles/retirement-settings";
import { updateRetirementProfile } from "@/server/services/profiles/update-retirement-profile";
import {
  zPlanEndAge,
  zRetirementAge,
} from "@/server/services/profiles/retirement-profile-people";
import { setTaxDataSyncEnabled } from "@/server/services/tax/tax-data-sync";

/** A person setup adds, named by their place in `people`: nobody has an id yet. */
const zPersonIndex = zInt4.min(0);

export const firstHouseholdInput = z
  .object({
    people: z.array(personInput).min(1),
    filingStatus: returnFilingStatusSchema,
    jobs: z.array(
      z.object({
        personIndex: zPersonIndex,
        employerName: z.string().trim().min(1),
        salary: salaryEntryWriteSchema.shape.salary,
        payPeriod: salaryEntryWriteSchema.shape.payPeriod,
      }),
    ),
    /** One retirement account and its balance today. Null: not entered, so no account and no
     *  snapshot are made. */
    savings: z
      .object({
        accountType: performanceAccountInput.shape.accountType,
        taxType: z.enum(PORTFOLIO_TAX_TYPE_VALUES),
        institution: performanceAccountInput.shape.institution,
        /** Null: held jointly. */
        ownerIndex: zPersonIndex.nullable(),
        balance: zNonNegativeDecimal,
      })
      .refine((s) => taxTypesHeldBy(s.accountType).includes(s.taxType), {
        message: "That kind of account doesn't hold that kind of money",
        path: ["taxType"],
      })
      .nullable(),
    /** Null: that step was skipped, so no Retirement Profile is made. */
    retirement: z
      .object({
        settings: retirementSettingsInput
          .pick({
            socialSecurityPia: true,
            returnAfterRetirement: true,
            annualInflation: true,
          })
          .extend({ retirementAge: zRetirementAge, endAge: zPlanEndAge })
          .superRefine(fitsColumnsOf(schema.retirementSettings)),
        /** A year's spending; left out, the profile reads the active Budget Profile. */
        retirementBudgetAmount: z.number().min(0).lt(1e12).optional(),
      })
      .nullable(),
    taxDataSync: z.boolean(),
  })
  .refine(
    ({ people, jobs }) => jobs.every((j) => j.personIndex < people.length),
    { message: "A job names a person who isn't in the list", path: ["jobs"] },
  )
  .refine(
    ({ people, savings }) =>
      !savings?.ownerIndex || savings.ownerIndex < people.length,
    {
      message: "The savings name a person who isn't in the list",
      path: ["savings"],
    },
  );

type FirstHousehold = z.output<typeof firstHouseholdInput>;
type Write = { db: DbOrTx; scope: { asOf: Date; today: CalendarDate } };

/** Each job, starting today, and its entry in the Salary Profile: no bonus, the return's W-4 box. */
async function addJobs(
  write: Write,
  salaryProfileId: number,
  people: readonly { id: number }[],
  jobs: FirstHousehold["jobs"],
) {
  const { db: tx, scope } = write;
  const created = await tx
    .insert(schema.jobs)
    .values(
      jobs.map(({ personIndex, employerName }) => ({
        personId: people[personIndex]!.id,
        employerName,
        startDate: scope.today,
      })),
    )
    .returning({ id: schema.jobs.id });
  const w4Box = w4BoxSetting(await listAppSettings(tx));
  const entries = await checkedSalaryEntries(
    write,
    Object.fromEntries(
      jobs.map(({ salary, payPeriod }, i) => [
        String(created[i]!.id),
        {
          ...BLANK_SALARY_ENTRY,
          salary,
          payPeriod,
          ...(w4Box && { w4FilingStatus: w4Box }),
        },
      ]),
    ),
  );
  await mergeSalaryEntries(tx, salaryProfileId, (stored) => ({
    ...stored,
    ...entries,
  }));
}

/** The account, and its balance in the first portfolio snapshot, dated today: where the plan,
 *  Portfolio and Net Worth read every balance. */
async function addSavings(
  { db: tx, scope }: Write,
  people: readonly { id: number }[],
  savings: NonNullable<FirstHousehold["savings"]>,
) {
  const { accountType, taxType, institution, ownerIndex, balance } = savings;
  const ownerPersonId = ownerIndex === null ? null : people[ownerIndex]!.id;
  const account = await createPerformanceAccount(
    tx,
    performanceAccountInput.parse({
      institution,
      accountType,
      ownerPersonId,
      ownershipType: ownerIndex === null ? "joint" : "individual",
      // Setup asks for retirement savings: the plan never spends Portfolio money.
      parentCategory: "Retirement",
    }),
  );
  await insertPortfolioSnapshot(
    tx,
    {
      snapshotDate: scope.today,
      accounts: [
        {
          institution,
          accountType,
          taxType,
          ownerPersonId,
          amount: balance,
          performanceAccountId: account!.id,
        },
      ],
    },
    scope.today,
  );
}

/** A new install's one Salary Profile, locked: the lock order puts it before the people. */
async function lockFirstSalaryProfile(tx: DbOrTx): Promise<number> {
  const [first] = await tx
    .select({ id: schema.salaryProfiles.id })
    .from(schema.salaryProfiles)
    .orderBy(
      asc(schema.salaryProfiles.createdAt),
      asc(schema.salaryProfiles.id),
    )
    .limit(1);
  const row = first && (await lockedRow(tx, schema.salaryProfiles, first.id));
  if (!row)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "There is no Salary Profile to save the jobs in",
    });
  return row.id;
}

/**
 * Stores a new install's household. Refused (CONFLICT) once a person exists or setup is complete,
 * checked under the people lock, so the same save sent twice adds nobody twice. Adding the first
 * person completes setup (`createPerson`).
 */
export async function saveFirstHousehold(
  { db, scope }: Write,
  input: FirstHousehold,
): Promise<void> {
  await db.transaction(async (tx) => {
    const write = { db: tx, scope };
    const salaryProfileId =
      input.jobs.length > 0 ? await lockFirstSalaryProfile(tx) : null;
    // The snapshot takes these too, but the lock order puts them before the people.
    if (input.savings) await lockOpenYears(tx, calendarYear(scope.today), []);
    await lockPeopleRows(tx);
    if (await onboardingWizardDone(tx))
      throw new TRPCError({
        code: "CONFLICT",
        message: "Setup is already saved. Reload the page to see it.",
      });

    await writeAppSetting(tx, SK_TAX_FILING_STATUS, input.filingStatus);
    const people: Awaited<ReturnType<typeof createPerson>>[] = [];
    for (const person of input.people)
      people.push(await createPerson(write, person));
    if (salaryProfileId !== null)
      await addJobs(write, salaryProfileId, people, input.jobs);
    if (input.savings) await addSavings(write, people, input.savings);

    if (input.retirement) {
      const { settings, retirementBudgetAmount } = input.retirement;
      const saved = await upsertRetirementSettings(write, {
        ...settings,
        personId: getPrimaryPerson(people)!.id,
      });
      if (retirementBudgetAmount !== undefined && saved?.profileId != null)
        await updateRetirementProfile(tx, {
          id: saved.profileId,
          retirementBudgetAmount,
        });
    }
    await setTaxDataSyncEnabled(tx, input.taxDataSync);
  });
}
