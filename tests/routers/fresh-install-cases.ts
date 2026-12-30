/**
 * The fresh-install cases, shared by the SQLite and PostgreSQL files: each
 * case starts from an empty database the real migrator (`db-migrate.ts`, as
 * a child process) has just set up, then goes through the app's procedures
 * the way a first run does. Each file supplies `fresh()` for its database.
 *
 * Imports only types from the app: the PostgreSQL file must point
 * DATABASE_URL at its database before the db module is first imported.
 */
import { it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { childFailure } from "../helpers/child-failure";
import { setupCodeFromLog } from "../helpers/setup-code";
import type { Session } from "next-auth";
import type { AppRouter } from "@/server/routers";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_ACTIVE_SALARY_PROFILE_ID,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";

type Caller = ReturnType<AppRouter["createCaller"]>;

export interface FreshInstall {
  /** A caller on this database; `null` is a signed-out visitor. */
  caller: (session: Session | null) => Caller;
  /** Row count of one table. */
  count: (table: string) => Promise<number>;
}

/** The signed-in first admin. */
export const firstAdminSession: Session = {
  user: {
    id: "fresh-install-admin",
    name: "First Admin",
    email: "admin@fresh.local",
    role: "admin",
  },
  expires: "2099-12-31T23:59:59.999Z",
};

/** Tax and contribution-limit tables the migrator fills from `tax-data/`. */
const TAX_TABLES = [
  "contribution_limits",
  "tax_brackets",
  "ltcg_brackets",
  "irmaa_brackets",
  "fpl_by_household",
  "tax_params",
];

/** Simulation presets and the asset classes they draw from (a built-in's mix is in no table). */
const PRESET_TABLES = [
  "mc_presets",
  "asset_class_params",
  "asset_class_correlations",
  "asset_class_buckets",
];

const TSX = path.join(process.cwd(), "node_modules", ".bin", "tsx");

/**
 * Run `tsx db-migrate.ts` with `env` (SQLITE_PATH or DATABASE_URL) and
 * throw with its output unless it exits 0. The child doesn't inherit the
 * runner's VITEST variables: db-migrate.ts does nothing when VITEST is set.
 */
export function runMigrator(env: Record<string, string> = {}): void {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env };
  for (const key of Object.keys(childEnv))
    if (key.startsWith("VITEST")) delete childEnv[key];
  const result = spawnSync(TSX, ["db-migrate.ts"], {
    cwd: process.cwd(),
    env: childEnv,
    encoding: "utf8",
    timeout: 180_000,
  });
  if (result.status !== 0) throw childFailure("db-migrate.ts", result);
}

type SetupAnswers = Parameters<Caller["settings"]["saveSetup"]>[0];

/** What setup collects from one saver, Robin, who left the savings, the Retirement budget and
 *  Social Security blank. */
const answers = {
  people: [{ name: "Robin", dateOfBirth: "1985-06-15", isPrimaryUser: true }],
  filingStatus: "HOH",
  jobs: [
    {
      personIndex: 0,
      employerName: "Employer",
      salary: 90_000,
      payPeriod: "monthly",
    },
  ],
  savings: [],
  retirement: {
    settings: {
      retirementAge: 65,
      endAge: 95,
      returnAfterRetirement: "0.05",
      annualInflation: "0.025",
    },
  },
  taxDataSync: false,
} satisfies SetupAnswers;

/** An account of Robin's, as the Savings step sends it. */
const rothIra = {
  accountType: "ira",
  taxType: "taxFree",
  institution: "Example Funds",
  ownerIndex: 0,
  balance: "250000",
} satisfies SetupAnswers["savings"][number];

/** The wizard's two saves: the first admin, then everything it asked. */
async function firstRun(
  install: FreshInstall,
  sent: SetupAnswers = answers,
): Promise<void> {
  await createFirstAdmin(install);
  await install.caller(firstAdminSession).settings.saveSetup(sent);
}

const createFirstAdmin = (
  install: FreshInstall,
  setupCode = setupCodeFromLog(),
) =>
  install.caller(null).settings.createLocalAdmin({
    setupCode,
    name: "First Admin",
    email: "admin@fresh.local",
    password: "Fresh-install-pass-1",
  });

/** Register every case. `fresh` returns a newly migrated empty database. */
export function freshInstallCases(fresh: () => Promise<FreshInstall>): void {
  const timeout = 180_000;

  it(
    "once an admin exists, only an admin saves the household, and nobody overwrites it",
    async () => {
      const install = await fresh();
      await createFirstAdmin(install);
      const admin = install.caller(firstAdminSession);
      const visitors = [
        install.caller(null),
        install.caller({
          ...firstAdminSession,
          user: { ...firstAdminSession.user, role: "viewer" },
        }),
      ];
      const refuseVisitors = async () => {
        const [signedOut, viewer] = visitors;
        await expect(
          signedOut!.settings.saveSetup(answers),
        ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
        await expect(viewer!.settings.saveSetup(answers)).rejects.toMatchObject(
          { code: "FORBIDDEN" },
        );
      };

      await refuseVisitors();
      expect(await install.count("people")).toBe(0);

      await admin.settings.saveSetup(answers);
      const saved = await admin.people.list();
      const jobsSaved = await install.count("jobs");
      await refuseVisitors();
      await expect(
        admin.settings.saveSetup({
          ...answers,
          people: [{ ...answers.people[0]!, name: "Someone Else" }],
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await admin.people.list()).toEqual(saved);
      expect(await install.count("jobs")).toBe(jobsSaved);
    },
    timeout,
  );

  it(
    "setup's last two calls: a wrong code stores nothing, and a save that fails after the admin exists needs only the save again",
    async () => {
      const install = await fresh();
      const signedIn = install.caller(firstAdminSession).settings;
      const stored = async () => ({
        admins: await install.count("local_admins"),
        people: await install.count("people"),
        ...(await signedIn.getFirstRunState()),
        ...(await signedIn.getOnboardingStatus()),
      });
      const untouched = {
        admins: 0,
        people: 0,
        adminNeeded: true,
        complete: false,
      };
      await expect(
        createFirstAdmin(install, "0000-0000-0000-0000"),
      ).rejects.toThrow(/isn't the setup code/);
      expect(await stored()).toEqual(untouched);

      await createFirstAdmin(install);
      const { annualInflation: _left, ...noInflation } =
        answers.retirement.settings;
      await expect(
        signedIn.saveSetup({
          ...answers,
          retirement: { settings: noInflation },
        }),
      ).rejects.toThrow(/needs its inflation rate/);
      const adminOnly = { ...untouched, admins: 1, adminNeeded: false };
      expect(await stored()).toEqual(adminOnly);
      // Sent again by mistake, the admin is refused and stays one.
      await expect(createFirstAdmin(install)).rejects.toThrow(/already exists/);

      await signedIn.saveSetup(answers);
      expect(await stored()).toEqual({
        ...adminOnly,
        people: 1,
        complete: true,
      });
    },
    timeout,
  );

  it(
    "migrates an empty database and fills the tax tables",
    async () => {
      const install = await fresh();
      for (const table of TAX_TABLES)
        expect(await install.count(table), table).toBeGreaterThan(0);
    },
    timeout,
  );

  it(
    "fills the simulation preset tables",
    async () => {
      const install = await fresh();
      for (const table of PRESET_TABLES)
        expect(await install.count(table), table).toBeGreaterThan(0);
    },
    timeout,
  );

  it(
    "simulated Coast FIRE runs instead of returning unreachable for lack of a preset",
    async () => {
      const install = await fresh();
      await firstRun(install);
      const admin = install.caller(firstAdminSession);
      // The first run enters no budget, so the Projection asks for one.
      expect(await admin.projection.computeProjection({})).toEqual({
        result: null,
        notConfigured: "no_retirement_budget",
      });
      const [profile] = await admin.retirement.retirementProfiles.list();
      await admin.retirement.retirementProfiles.update({
        id: profile!.id,
        retirementBudgetAmount: 48_000,
      });
      const { result } = await admin.projection.computeCoastFireSimulation({});
      expect(result).not.toBeNull();
      expect(result!.probesRun).toBeGreaterThan(0);
    },
    timeout,
  );

  it(
    "starts with the Balanced mix, so nothing asks what the plan grows at",
    async () => {
      const install = await fresh();
      await firstRun(install);
      const admin = install.caller(firstAdminSession);
      expect(await install.count("return_rate_table")).toBe(0);
      const [profile] = await admin.retirement.retirementProfiles.list();
      expect(
        await admin.growthModel.get({ retirementProfileId: profile!.id }),
      ).toMatchObject({ growthChoice: "default", mixIssue: "none" });
      expect(await admin.growthModel.listUnanswered()).toEqual({
        profiles: [],
        typedRates: false,
      });
      expect(await admin.projection.computeProjection({})).not.toMatchObject({
        notConfigured: "no_growth_choice",
      });
      expect(await admin.projection.computeCoastFire({})).not.toMatchObject({
        notConfigured: "no_growth_choice",
      });
    },
    timeout,
  );

  it(
    "first-run state says an admin is needed when there is none",
    async () => {
      const settings = (await fresh()).caller(null).settings;
      const state = await settings.getFirstRunState();
      expect(state).toMatchObject({ adminNeeded: true });
    },
    timeout,
  );

  it(
    "setup stores the people, their pay with the W-4 box, the filing status and a Retirement profile",
    async () => {
      const install = await fresh();
      await firstRun(install, {
        ...answers,
        people: [
          { name: "Sasha", dateOfBirth: "1987-01-01" },
          ...answers.people,
        ],
      });
      const admin = install.caller(firstAdminSession);
      const people = await admin.people.list();
      expect(people.map((p) => [p.name, p.isPrimaryUser])).toEqual([
        ["Sasha", false],
        ["Robin", true],
      ]);
      const jobs = (await admin.jobs.list()).filter((j) => !j.isSpeculative);
      expect(jobs).toMatchObject([
        { personId: people[0]!.id, employerName: "Employer" },
      ]);
      const [salaryProfile] = await admin.salaryProfile.list();
      expect(salaryProfile!.salaries).toEqual({
        [String(jobs[0]!.id)]: {
          ...BLANK_SALARY_ENTRY,
          salary: 90_000,
          payPeriod: "monthly",
          w4FilingStatus: "HOH",
        },
      });
      const settings = await admin.settings.appSettings.list();
      expect(settings.find((s) => s.key === SK_TAX_FILING_STATUS)?.value).toBe(
        "HOH",
      );
      const profiles = await admin.retirement.retirementProfiles.list();
      expect(profiles).toHaveLength(1);
      const rows = await admin.retirement.retirementSettings.list();
      expect(rows.map((r) => [r.personId, r.profileId])).toEqual(
        people.map((p) => [p.id, profiles[0]!.id]),
      );
    },
    timeout,
  );

  it(
    "setup with its Income and Retirement steps skipped makes no job and no Retirement profile",
    async () => {
      const install = await fresh();
      await firstRun(install, { ...answers, jobs: [], retirement: null });
      const admin = install.caller(firstAdminSession);
      expect(await admin.people.list()).toHaveLength(1);
      expect((await admin.jobs.list()).filter((j) => !j.isSpeculative)).toEqual(
        [],
      );
      expect(await admin.retirement.retirementProfiles.list()).toEqual([]);
    },
    timeout,
  );

  it(
    "a setup save that fails near its end stores nothing; sent again it saves once, even twice at once",
    async () => {
      const install = await fresh();
      await createFirstAdmin(install);
      const admin = install.caller(firstAdminSession);
      const stored = async () => ({
        people: await install.count("people"),
        jobs: await install.count("jobs"),
        settings: await install.count("app_settings"),
        salaries: (await admin.salaryProfile.list()).map((p) => p.salaries),
        retirement: await install.count("retirement_settings"),
        accounts: await install.count("performance_accounts"),
        snapshots: await install.count("portfolio_snapshots"),
        balances: await install.count("portfolio_accounts"),
        yearRecords: await install.count("account_performance"),
      });
      const before = await stored();
      // Refused where the retirement settings are written, after everything but the tax choice.
      const { annualInflation: _left, ...noInflation } =
        answers.retirement.settings;
      await expect(
        admin.settings.saveSetup({
          ...answers,
          savings: [rothIra],
          retirement: { settings: noInflation },
        }),
      ).rejects.toThrow(/needs its inflation rate/);
      expect(await stored()).toEqual(before);
      expect(await admin.settings.getOnboardingStatus()).toEqual({
        complete: false,
      });

      const withSavings = { ...answers, savings: [rothIra] };
      const both = await Promise.allSettled([
        admin.settings.saveSetup(withSavings),
        admin.settings.saveSetup(withSavings),
      ]);
      expect(both.map((r) => r.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      await expect(admin.settings.saveSetup(answers)).rejects.toThrow(
        /already saved/,
      );
      expect(await stored()).toMatchObject({
        people: 1,
        accounts: 1,
        snapshots: 1,
        balances: 1,
      });
    },
    timeout,
  );

  it(
    "a typed Retirement budget gives setup its first answer, marked for the Social Security not entered",
    async () => {
      const install = await fresh();
      await firstRun(install, {
        ...answers,
        retirement: { ...answers.retirement, retirementBudgetAmount: 48_000 },
      });
      const admin = install.caller(firstAdminSession);
      const { baseline, notes } =
        await admin.projection.readings.getPlanVerdict();
      // Nothing saved, so the first retirement year (born 1985, retiring at 65) has no money.
      expect(baseline).toMatchObject({
        holds: false,
        failure: { year: 2050, label: "2050 (Robin 65)", reason: "depleted" },
      });
      expect(notes).toEqual([
        expect.stringMatching(/^Social Security not entered/),
      ]);
      // Blank savings are not entered: no account and no $0 snapshot.
      expect(await install.count("performance_accounts")).toBe(0);
      expect(await install.count("portfolio_snapshots")).toBe(0);
    },
    timeout,
  );

  it(
    "setup's savings account is today's snapshot, which Portfolio, Net Worth and the plan read",
    async () => {
      const install = await fresh();
      await firstRun(install, {
        ...answers,
        savings: [rothIra],
        retirement: { ...answers.retirement, retirementBudgetAmount: 48_000 },
      });
      const admin = install.caller(firstAdminSession);
      const [robin] = await admin.people.list();
      const [account] = await admin.performance.performanceAccounts.list();
      expect(account).toMatchObject({
        accountLabel: "Robin IRA (Example Funds)",
        ownerPersonId: robin!.id,
        ownershipType: "individual",
        parentCategory: "Retirement",
      });
      const latest = await admin.netWorth.portfolioSnapshots.getLatest();
      expect(latest!.accounts).toMatchObject([
        {
          performanceAccountId: account!.id,
          accountType: "ira",
          taxType: "taxFree",
          ownerPersonId: robin!.id,
          parentCategory: "Retirement",
        },
      ]);
      expect(Number(latest!.accounts[0]!.amount)).toBe(250_000);
      const netWorth = await admin.netWorth.computeSummary({});
      expect(netWorth.portfolioTotal).toBe(250_000);

      const { result } = await admin.projection.computeProjection({});
      const years = result!.projectionByYear;
      // The answer says it counts nothing saved from now on.
      for (const year of years)
        if (year.phase === "accumulation")
          expect(year.totalEmployee + year.totalEmployer, `${year.year}`).toBe(
            0,
          );
      // All of it is Roth money, and it has grown by the last working year.
      const lastWorking = years.findLast((y) => y.phase === "accumulation")!;
      expect(lastWorking.balanceByTaxType.taxFree).toBeGreaterThan(250_000);
      expect(lastWorking.balanceByTaxType.preTax).toBe(0);
      const { baseline } = await admin.projection.readings.getPlanVerdict();
      // With nothing entered it fails in 2050, the first year of retirement.
      if (!("failure" in baseline) || !baseline.failure)
        throw new Error("$250,000 can't pay $48,000 a year from 65 to 95");
      expect(baseline.failure.year).toBeGreaterThan(2050);

      // The first balance is where the year starts, not a gain.
      const { accountRows } = await admin.performance.computeSummary();
      expect(accountRows).toMatchObject([
        {
          beginningBalance: 250_000,
          yearlyGainLoss: 0,
          endingBalance: 250_000,
        },
      ]);
    },
    timeout,
  );

  it(
    "setup's several accounts share one snapshot, and a 401(k)'s two parts are one account",
    async () => {
      const install = await fresh();
      const part = {
        ...rothIra,
        accountType: "401k",
        institution: "Example Plans",
      } as const;
      await firstRun(install, {
        ...answers,
        people: [
          ...answers.people,
          { name: "Sasha", dateOfBirth: "1986-01-01", isPrimaryUser: false },
        ],
        filingStatus: "MFJ",
        savings: [
          rothIra,
          { ...part, taxType: "preTax", balance: "60000" },
          { ...part, taxType: "taxFree", balance: "20000" },
          { ...rothIra, ownerIndex: 1, balance: "0" },
        ],
      });
      const admin = install.caller(firstAdminSession);
      expect(await install.count("portfolio_snapshots")).toBe(1);
      expect(
        (await admin.performance.performanceAccounts.list())
          .map((a) => a.accountLabel)
          .sort(),
      ).toEqual([
        "Robin 401k (Example Plans)",
        "Robin IRA (Example Funds)",
        "Sasha IRA (Example Funds)",
      ]);
      const latest = await admin.netWorth.portfolioSnapshots.getLatest();
      // A typed $0 is stored as $0.
      expect(latest!.accounts.map((a) => Number(a.amount)).sort()).toEqual([
        0, 20_000, 250_000, 60_000,
      ]);
      const { portfolioTotal } = await admin.netWorth.computeSummary({});
      expect(portfolioTotal).toBe(330_000);
    },
    timeout,
  );

  it(
    "savings left blank in setup: the first snapshot adds the account and its balance, and the answer counts it",
    async () => {
      const install = await fresh();
      await firstRun(install, {
        ...answers,
        retirement: { ...answers.retirement, retirementBudgetAmount: 48_000 },
      });
      const admin = install.caller(firstAdminSession);
      const { create, getLatest } = admin.netWorth.portfolioSnapshots;
      const verdictYear = async () => {
        const { baseline } = await admin.projection.readings.getPlanVerdict();
        return "failure" in baseline ? baseline.failure?.year : undefined;
      };
      expect(await getLatest()).toBeNull();
      expect(await verdictYear()).toBe(2050);

      const [robin] = await admin.people.list();
      const year = new Date().getFullYear();
      const part = {
        institution: "Example Funds",
        accountType: "401k",
        ownerPersonId: robin!.id,
        newAccount: true,
      } as const;
      // One account in two parts: Traditional and Roth.
      await create({
        snapshotDate: `${year - 1}-12-30`,
        accounts: [
          { ...part, taxType: "preTax", amount: "200000" },
          { ...part, taxType: "taxFree", amount: "50000" },
        ],
      });
      const [account, twin] =
        await admin.performance.performanceAccounts.list();
      expect(twin).toBeUndefined();
      expect(account).toMatchObject({
        accountLabel: "Robin 401k (Example Funds)",
        parentCategory: "Retirement",
      });
      const linked = { performanceAccountId: account!.id };
      expect((await getLatest())!.accounts).toMatchObject([linked, linked]);
      expect(await verdictYear()).toBeGreaterThan(2050);

      // Added later: the brokerage needs its category, and is a new account beside the first.
      const brokerage = {
        institution: "Example Brokers",
        accountType: "brokerage",
        taxType: "afterTax",
        ownerPersonId: null,
        amount: "40000",
        newAccount: true,
      } as const;
      const today = {
        snapshotDate: `${year}-01-02`,
        accounts: [
          // The same name in other letters links the account it has.
          {
            ...part,
            institution: "example funds",
            taxType: "preTax",
            amount: "205000",
          },
          brokerage,
        ],
      } as const;
      await expect(
        create({ ...today, accounts: [...today.accounts] }),
      ).rejects.toThrow(/Choose a Category/);
      expect(await install.count("performance_accounts")).toBe(1);
      await create({
        ...today,
        accounts: [
          today.accounts[0],
          { ...brokerage, parentCategory: "Portfolio" },
        ],
      });
      expect(
        (await admin.performance.performanceAccounts.list()).map((a) => [
          a.accountLabel,
          a.parentCategory,
        ]),
      ).toEqual([
        ["Robin 401k (Example Funds)", "Retirement"],
        ["Joint Brokerage (Example Brokers)", "Portfolio"],
      ]);
      // Its money isn't a gain.
      const { accountRows } = await admin.performance.computeSummary();
      expect(
        accountRows.find(
          (r) => r.year === year && r.accountType === "brokerage",
        ),
      ).toMatchObject({ yearlyGainLoss: 0, endingBalance: 40_000 });

      await expect(
        create({
          snapshotDate: `${year}-01-03`,
          accounts: [{ ...brokerage, parentCategory: "Retirement" }],
        }),
      ).rejects.toThrow(/its category is Portfolio/);
    },
    timeout,
  );

  it(
    "setup refuses a kind of money the account can't hold, and an owner who isn't in the list",
    async () => {
      const install = await fresh();
      await createFirstAdmin(install);
      const { saveSetup } = install.caller(firstAdminSession).settings;
      await expect(
        saveSetup({
          ...answers,
          savings: [rothIra, { ...rothIra, accountType: "hsa" }],
        }),
      ).rejects.toThrow(/doesn't hold that kind of money/);
      await expect(
        saveSetup({
          ...answers,
          savings: [rothIra, { ...rothIra, ownerIndex: 1 }],
        }),
      ).rejects.toThrow(/isn't in the list/);
      expect(await install.count("people")).toBe(0);
    },
    timeout,
  );

  it(
    "after the first run and a budget profile, the active profiles save as a Plan",
    async () => {
      const install = await fresh();
      await firstRun(install);
      const admin = install.caller(firstAdminSession);
      const budget = await admin.budget.createProfile({ name: "Household" });
      await admin.budget.setActiveProfile({ id: budget.id });

      // The active profile of each kind, as the Plans bar reads them.
      const settings = await admin.settings.appSettings.list();
      const active = (key: string) => {
        const value = settings.find((s) => s.key === key)?.value;
        return value == null ? undefined : Number(value);
      };
      const [firstRetirement] =
        await admin.retirement.retirementProfiles.list();
      const ids = {
        salaryProfileId: active(SK_ACTIVE_SALARY_PROFILE_ID),
        contributionProfileId: active(SK_ACTIVE_CONTRIB_PROFILE_ID),
        budgetProfileId: budget.id,
        retirementProfileId:
          active(SK_ACTIVE_RETIREMENT_PROFILE_ID) ?? firstRetirement?.id,
      };
      for (const [kind, id] of Object.entries(ids))
        expect(id, kind).toEqual(expect.any(Number));

      const plan = await admin.settings.scenarios.create({
        name: "Current",
        salaryProfileId: ids.salaryProfileId!,
        contributionProfileId: ids.contributionProfileId!,
        budgetProfileId: ids.budgetProfileId,
        retirementProfileId: ids.retirementProfileId!,
      });
      expect(plan).toMatchObject({ name: "Current", ...ids });
    },
    timeout,
  );
}
