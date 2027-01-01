/** The Profile settings band: every setting shows with no click, in one order, locked or not, and
 *  each edit saves through the same mutation as before. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, utilsCalledPaths } from "./trpc-mock";
import { makeSettings } from "./fixtures/retirement-settings";
import { ProfileSettingsBand } from "@/components/retirement/profile-settings-band";
import type { PerPersonSettings } from "@/components/retirement/sections/types";

let locked = false;

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/components/ui/edit-lock-toggle", () => ({
  EDIT_LOCK_KEYS: { profileEditLocked: "profile-edit-locked" },
  ProfileLockToggle: () => null,
  useEditLock: () => [locked, vi.fn()],
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const person = (
  personId: number,
  name: string,
  ssStartAge: number,
  socialSecurityPia: string | null,
) => ({
  personId,
  name,
  retirementAge: 60 + personId,
  endAge: 90 + personId,
  ssStartAge,
  socialSecurityPia,
});

const ALEX = person(1, "Alex", 67, "2000");
const SAM = person(2, "Sam", 70, null);
const KIM = person(3, "Kim", 62, "900");

function band(people: ReturnType<typeof person>[] | null, admin = true) {
  return render(
    <ProfileSettingsBand
      settings={makeSettings({ socialSecurityPia: "1500", ssStartAge: 66 })}
      perPersonSettings={people as PerPersonSettings}
      profiles={[{ id: 1, name: "Plan" }]}
      activeProfileId={1}
      onActivate={vi.fn()}
      admin={admin}
    >
      {() => <span>Mix</span>}
    </ProfileSettingsBand>,
  );
}

/** The chip a label names, as its text. */
const chip = (label: string) =>
  screen.getByText(label).closest("[data-chip]")?.textContent;

beforeEach(() => {
  locked = false;
  resetTrpcMock();
});

describe("ProfileSettingsBand", () => {
  it.each([true, false])(
    "shows both people's Social Security with no click (locked: %s)",
    (isLocked) => {
      locked = isLocked;
      band([ALEX, SAM]);
      expect(chip("Alex's SS")).toBe("Alex's SS$2,000.00/mo");
      expect(chip("Sam's SS")).toBe("Sam's SSNot entered");
      expect(chip("SS Start Age")).toBe("SS Start AgeAlex67Sam70");
      expect(screen.queryByText(/▼|▲/)).toBeNull();
    },
  );

  it("shows three people's values", () => {
    band([ALEX, SAM, KIM]);
    expect(chip("Kim's SS")).toBe("Kim's SS$900.00/mo");
    expect(chip("SS Start Age")).toBe("SS Start AgeAlex67Sam70Kim62");
    expect(chip("Retire")).toBe("RetireAlex61Sam62Kim63");
  });

  it.each([
    ["one person", [ALEX], "$2,000.00/mo", "67"],
    ["no per-person list", null, "$1,500.00/mo", "66"],
  ])("shows no name for %s", (_case, people, amount, age) => {
    band(people);
    expect(chip("SS Benefit")).toBe(`SS Benefit${amount}`);
    expect(chip("SS Start Age")).toBe(`SS Start Age${age}`);
  });

  it("the shared padlock locks every control in the band (form controls; buttons aren't counted)", () => {
    locked = true;
    band([ALEX, SAM]);
    const open = [
      "combobox",
      "textbox",
      "spinbutton",
      "checkbox",
      "radio",
      "switch",
    ]
      .flatMap((role) => screen.queryAllByRole(role))
      .filter((c) => !c.matches(":disabled"));
    expect(open).toEqual([]);
    locked = false;
    band([ALEX, SAM]);
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
  });

  it("groups ages and Social Security, then spending, then growth, each under its row label", () => {
    locked = true;
    const { container } = band([ALEX, SAM]);
    const text = container.textContent!;
    const at = [
      "Profile",
      "your saved settings",
      "Plan",
      "When",
      "Retire",
      "Through",
      "Alex's SS",
      "Sam's SS",
      "SS Start Age",
      "Spending",
      "Strategy",
      "Spending raise",
      "Bracket Ceiling",
      "Growth",
      "Inflation",
      "Mix",
    ].map((label) => text.indexOf(label));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("saves one person's amount and start age to that person", () => {
    band([ALEX, SAM]);
    const edit = (shown: string, typed: string) => {
      fireEvent.click(screen.getByText(shown));
      const input = screen.getByRole("spinbutton");
      fireEvent.change(input, { target: { value: typed } });
      fireEvent.blur(input);
    };
    edit("Not entered", "1200");
    edit("Not entered", "0"); // a typed $0 is an amount
    edit("$2,000.00/mo", ""); // cleared: not entered again
    edit("70", "68");
    edit("67", "75"); // past the last claiming age: refused
    expect(
      mutationCalls("retirement.retirementProfilePeople.upsertPerson"),
    ).toEqual([
      { profileId: 1, personId: 2, socialSecurityPia: "1200" },
      { profileId: 1, personId: 2, socialSecurityPia: "0" },
      { profileId: 1, personId: 1, socialSecurityPia: null },
      { profileId: 1, personId: 2, ssStartAge: 68 },
    ]);
    expect(utilsCalledPaths()).toEqual(["invalidate"]);
  });

  it.each([
    ["locked", true, true],
    ["not an admin", false, false],
  ])("offers no control while %s", (_case, isLocked, admin) => {
    locked = isLocked;
    band([ALEX, SAM], admin);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
