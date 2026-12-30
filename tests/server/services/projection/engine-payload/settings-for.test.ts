import "../../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  settingsFor,
  perPersonSettingsFor,
  type ActiveProfileRows,
} from "@/server/services/projection/engine-payload/settings-for";
import { buildSocialSecurityEntries } from "@/lib/pure/retirement/social-security-entries";

// An invented household: profile 1 is active, profile 2 is another one.
// Each person's settings come from their own profile-people row in the
// active profile; a person with no row reads the household person's ages
// and start age. Social Security and the raise rate are only their own.
type Rows = ActiveProfileRows;
type ProfilePersonRow = Rows["profilePeople"][number];

/** The household person's (person 1's) own row. */
const household = {
  profileId: 1,
  personId: 1,
  retirementAge: 65,
  endAge: 95,
  socialSecurityPia: "2000",
  ssStartAge: 67,
  ruleOf55Override: null,
  salaryAnnualIncrease: null,
} as ProfilePersonRow;

const profilePerson = (over: Partial<ProfilePersonRow>) =>
  ({
    profileId: 1,
    personId: 2,
    retirementAge: 60,
    endAge: 90,
    socialSecurityPia: "1800",
    ssStartAge: 70,
    ruleOf55Override: true,
    salaryAnnualIncrease: "0.09",
    ...over,
  }) as ProfilePersonRow;

const rows = (over: Partial<Rows> = {}): Rows => ({
  profilePeople: [household],
  household,
  ...over,
});

/** A plan from 2026 with nobody working. */
const noJobs = { status: "Single", jobs: [], year: 2026 } as const;

describe("settingsFor", () => {
  it("a person with no row reads the household person's ages and start age, and no benefit or raise rate", () => {
    expect(settingsFor(2, rows())).toEqual({
      retirementAge: 65,
      endAge: 95,
      // No per-person row: no raise rate is stored (warned, never the primary's).
      salaryAnnualIncrease: null,
      // No per-person row: no benefit is stored (warned, never the household's).
      socialSecurityPia: null,
      ssStartAge: 67,
      // No per-person row: not overridden.
      ruleOf55Override: true,
    });
  });

  it("a profile-people row only: its values, the raise rate its own", () => {
    expect(
      settingsFor(2, rows({ profilePeople: [profilePerson({})] })),
    ).toEqual({
      retirementAge: 60,
      endAge: 90,
      salaryAnnualIncrease: 0.09,
      socialSecurityPia: "1800",
      ssStartAge: 70,
      ruleOf55Override: true,
    });
  });

  it("a profile-people row's empty start age reads the household person's", () => {
    const pp = profilePerson({ ssStartAge: null });
    expect(settingsFor(2, rows({ profilePeople: [pp] })).ssStartAge).toBe(67);
  });

  it("a profile-people row's empty benefit is missing, never the household person's", () => {
    const pp = profilePerson({ socialSecurityPia: null });
    expect(
      settingsFor(2, rows({ profilePeople: [household, pp] }))
        .socialSecurityPia,
    ).toBeNull();
  });

  it("an empty raise rate is missing, never another person's", () => {
    const primary = profilePerson({
      personId: 1,
      salaryAnnualIncrease: "0.04",
    });
    const pp = profilePerson({ salaryAnnualIncrease: null });
    expect(
      settingsFor(2, rows({ profilePeople: [primary, pp] }))
        .salaryAnnualIncrease,
    ).toBeNull();
  });

  it("an empty Rule of 55 setting is not overridden, whatever another person's is", () => {
    const off = profilePerson({ personId: 1, ruleOf55Override: false });
    const pp = profilePerson({ ruleOf55Override: null });
    const own = settingsFor(2, rows({ profilePeople: [off, pp] }));
    expect(own.ruleOf55Override).toBe(true);
  });

  it("an explicit 0 raise rate stays 0", () => {
    const pp = profilePerson({ salaryAnnualIncrease: "0" });
    expect(
      settingsFor(2, rows({ profilePeople: [pp] })).salaryAnnualIncrease,
    ).toBe(0);
  });

  it("a stored raise rate that holds no number reads as none stored", () => {
    const pp = profilePerson({ salaryAnnualIncrease: "abc" });
    expect(
      settingsFor(2, rows({ profilePeople: [pp] })).salaryAnnualIncrease,
    ).toBeNull();
  });

  it("a stored benefit that holds no number is missing, warned, and counts no benefit", () => {
    const people = [
      { id: 1, name: "Avery", dateOfBirth: "1980-04-02" },
      { id: 2, name: "Blake", dateOfBirth: "1982-09-15" },
    ] as Parameters<typeof perPersonSettingsFor>[0];
    const pp = profilePerson({ socialSecurityPia: "abc" });
    const profile = rows({ profilePeople: [household, pp] });
    expect(settingsFor(2, profile).socialSecurityPia).toBeNull();
    // A number followed by text is refused too, as a save refuses it: the
    // engine's parseFloat and the screens' Number() would read it apart.
    for (const stored of ["12abc", "1,200", ""]) {
      const partial = profilePerson({ socialSecurityPia: stored });
      expect(
        settingsFor(2, rows({ profilePeople: [partial] })).socialSecurityPia,
      ).toBeNull();
    }
    const { perPersonSettings, notes } = perPersonSettingsFor(
      people,
      profile,
      noJobs,
    );
    expect(notes).toEqual([
      expect.stringMatching(/^Social Security not entered for Blake,/),
    ]);
    const entries = buildSocialSecurityEntries(perPersonSettings, "Single");
    expect(entries[1]!.annualAmount).toBe(0);
  });
});

describe("perPersonSettingsFor", () => {
  it("a January 1 birth claims on the prior year's FRA, in its own birth year", () => {
    // PIA 2,000 a month claimed at 67 (804 months): born 1960-01-01, FRA
    // is 66y 10m (20 CFR 404.102), so 2 months of credits at 2/3% each
    // (20 CFR 404.313): 2,026.67, not 1960's FRA of 67 and 2,000.
    const people = [
      { id: 1, name: "Avery", dateOfBirth: "1960-01-01" },
    ] as Parameters<typeof perPersonSettingsFor>[0];
    const [avery] = perPersonSettingsFor(
      people,
      rows({}),
      noJobs,
    ).perPersonSettings;
    expect(avery).toMatchObject({ birthYear: 1960, dateOfBirth: "1960-01-01" });
    const [entry] = buildSocialSecurityEntries(
      [{ ...avery!, socialSecurityPia: "2000", ssStartAge: 67 }],
      "Single",
    );
    expect(entry!.birthYear).toBe(1960);
    expect(entry!.annualAmount / 12).toBeCloseTo(2_026.67, 2);
  });

  it("adds the what-if retirement age, shows the raise rate as text, and names who has none", () => {
    const people = [
      { id: 1, name: "Avery", dateOfBirth: "1980-04-02" },
      { id: 2, name: "Blake", dateOfBirth: "1982-09-15" },
    ] as Parameters<typeof perPersonSettingsFor>[0];
    const { perPersonSettings, enginePeople, notes } = perPersonSettingsFor(
      people,
      rows({ profilePeople: [household, profilePerson({})] }),
      { ...noJobs, retirementAgeDelta: 2 },
    );
    expect(enginePeople).toEqual([
      { personId: 1, birthYear: 1980, birthMonth: 4 },
      { personId: 2, birthYear: 1982, birthMonth: 9 },
    ]);
    expect(perPersonSettings).toEqual([
      {
        personId: 1,
        name: "Avery",
        isPrimary: true,
        birthYear: 1980,
        dateOfBirth: "1980-04-02",
        retirementAge: 67,
        endAge: 95,
        // No raise typed: null reaches the engine, which follows inflation.
        salaryAnnualIncrease: null,
        socialSecurityPia: "2000",
        ssStartAge: 67,
        // At full retirement age: all of it.
        socialSecurityMonthlyAtStart: 2000,
        ruleOf55Override: true,
      },
      {
        personId: 2,
        name: "Blake",
        isPrimary: false,
        birthYear: 1982,
        dateOfBirth: "1982-09-15",
        retirementAge: 62,
        endAge: 90,
        salaryAnnualIncrease: "0.09",
        socialSecurityPia: "1800",
        ssStartAge: 70,
        // 36 months late at 2/3% each: 124% (20 CFR 404.313).
        socialSecurityMonthlyAtStart: 2232,
        ruleOf55Override: true,
      },
    ]);
    expect(notes).toEqual([]);
  });

  it("names a person with no benefit stored, and gives them their full retirement age to start at", () => {
    const people = [
      { id: 1, name: "Avery", dateOfBirth: "1980-04-02" },
      { id: 2, name: "Blake", dateOfBirth: "1982-09-15" },
    ] as Parameters<typeof perPersonSettingsFor>[0];
    const blake = profilePerson({
      socialSecurityPia: null,
      ssStartAge: null,
    });
    const own = { ...household, ssStartAge: null };
    const { perPersonSettings, notes } = perPersonSettingsFor(
      people,
      rows({ profilePeople: [own, blake], household: own }),
      noJobs,
    );
    expect(notes).toEqual([
      expect.stringMatching(/^Social Security not entered for Blake,/),
    ]);
    // Born 1960 or later: a full retirement age of 67.
    expect(perPersonSettings[1]).toMatchObject({
      socialSecurityPia: null,
      socialSecurityMonthlyAtStart: null,
      ssStartAge: 67,
    });
  });

  it("a typed $0 is an amount: the plan pays none, the same as not entered, with no note", () => {
    const people = [
      { id: 1, name: "Avery", dateOfBirth: "1980-04-02" },
    ] as Parameters<typeof perPersonSettingsFor>[0];
    const run = (socialSecurityPia: string | null) => {
      const own = { ...household, socialSecurityPia };
      const { perPersonSettings, notes } = perPersonSettingsFor(
        people,
        rows({ profilePeople: [own], household: own }),
        noJobs,
      );
      const [entry] = buildSocialSecurityEntries(perPersonSettings, "Single");
      return { annual: entry!.annualAmount, notes };
    };
    expect(run("0.00")).toEqual({ annual: 0, notes: [] });
    expect(run(null)).toEqual({
      annual: 0,
      notes: [expect.stringMatching(/^Social Security not entered,/)],
    });
  });
});
