/**
 * Manager-level smoke test before the split of
 * profiles/salary/salary-profile-manager.tsx (smoke
 * tests before any split;
 * target-architecture § 8.7: manager smoke). A dated temporary net: the
 * split that replaces the file replaces this test. The shared salary
 * sections inside it are covered by salary-sections.test.tsx.
 *
 * Invented household: Priya (a job in both profiles) and Tomas (a job only
 * the second profile sets).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import type { RouterOutputs } from "@/lib/trpc";
import { TooltipProvider } from "@/components/ui/tooltip";
import { renderWithApp } from "../helpers/render-with-app";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import { formatCurrency } from "@/lib/utils/format";
import {
  mutationCalls,
  resetTrpcMock,
  setQuery,
  utilsCalledPaths,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn(async () => true),
  promptText: vi.fn(async () => null),
}));

import { SalaryProfileManager } from "@/components/profiles/salary/salary-profile-manager";
import { confirm } from "@/components/ui/confirm-dialog";

type ProfileList = RouterOutputs["salaryProfile"]["list"];
type ProfileDetail = NonNullable<RouterOutputs["salaryProfile"]["getById"]>;
type JobOption = ProfileDetail["salaryDetails"][number]["jobOptions"][number];

const entry = (salary: number) => ({
  ...BLANK_SALARY_ENTRY,
  salary,
  bonusPercent: 0.1,
});
const profiles: ProfileList = [
  {
    id: 7,
    name: "This Year",
    isActive: true,
    description: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    salaries: { "10": entry(118000) },
    pinnedCount: 1,
    pinnedSalaryTotal: 118000,
  },
  {
    id: 8,
    name: "Both Working",
    isActive: false,
    description: "Tomas back full time",
    createdAt: "2026-03-01T00:00:00.000Z",
    salaries: { "10": entry(118000), "20": entry(76000) },
    pinnedCount: 2,
    pinnedSalaryTotal: 194000,
  },
];

function jobOption(
  id: number,
  employerName: string,
  salary: number | null,
): JobOption {
  return {
    id,
    employerName,
    startDate: "2021-04-05",
    endDate: null,
    firstCheckEarlyYear: null,
    firstCheckOnTimeYear: null,
    hasEntry: salary !== null,
    ...BLANK_SALARY_ENTRY,
    salary: salary ?? 0,
    bonusPercent: salary !== null ? 0.1 : 0,
    bonusDestination: "budget",
    earningRows: [],
    effectiveSalary: salary ?? 0,
    estimatedBonus: salary !== null ? salary * 0.1 : 0,
    formulaBonus: salary !== null ? salary * 0.1 : 0,
  };
}

function detail(id: number): ProfileDetail {
  const p = profiles.find((x) => x.id === id)!;
  const rows = [
    {
      personId: 1,
      personName: "Priya",
      job: jobOption(10, "Northwind", 118000),
    },
    {
      personId: 2,
      personName: "Tomas",
      job: jobOption(20, "Harbor Schools", id === 8 ? 76000 : null),
    },
  ];
  const salaryDetails = rows.map(({ personId, personName, job }) => {
    const { id: jobId, startDate: _s, endDate: _e, ...rest } = job;
    return { personId, personName, jobId, jobOptions: [job], ...rest };
  });
  return {
    id: p.id,
    name: p.name,
    isActive: p.isActive,
    description: p.description,
    createdAt: p.createdAt,
    salaries: p.salaries,
    notes: [],
    salaryDetails,
    combinedIncome: salaryDetails.reduce(
      (s, d) => s + (d.effectiveSalary ?? 0) + (d.estimatedBonus ?? 0),
      0,
    ),
  };
}

beforeEach(() => {
  resetTrpcMock();
  localStorage.clear();
  setQuery("salaryProfile.list", profiles);
  setQuery("salaryProfile.getById", (input) =>
    detail((input as { id: number }).id),
  );
});

const renderManager = (locked = false) =>
  renderWithApp(
    <TooltipProvider>
      <SalaryProfileManager canEdit locked={locked} />
    </TooltipProvider>,
    { name: "Priya", role: "admin" },
  );

/** Clicks a profile's row in the list (the row, not its rename field). */
const selectRow = (name: string) =>
  fireEvent.click(
    screen.getAllByRole("button", { name: new RegExp(`^${name}`) })[0]!,
  );

describe("SalaryProfileManager smoke", () => {
  it("lists the profiles and opens the active one: who is in it and for how much", () => {
    renderManager();
    expect(screen.getAllByText("This Year").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Both Working").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("spinbutton", { name: "Priya salary" }),
    ).toHaveValue(118000);
    // Tomas has no entry in the active profile: shown, contributing $0.
    expect(screen.getByText("Not in this profile")).toBeInTheDocument();
    expect(document.body).toHaveTextContent(formatCurrency(118000 * 1.1));
  });

  it("selecting another profile shows its entries", () => {
    renderManager();
    selectRow("Both Working");
    expect(
      screen.getByRole("spinbutton", { name: "Tomas salary" }),
    ).toHaveValue(76000);
  });

  it("a person whose only job has ended opens on none, and can pick it", () => {
    setQuery("salaryProfile.getById", () => {
      const view = detail(8);
      const none = { jobId: null, employerName: null, hasEntry: false };
      const salaryDetails = view.salaryDetails.map((row) =>
        row.personName === "Tomas" ? { ...row, ...none } : row,
      );
      return { ...view, salaryDetails };
    });
    renderManager();
    const picker = screen.getByRole("combobox", { name: "Tomas's job" });
    expect(picker).toHaveDisplayValue("No active job");
    fireEvent.change(picker, { target: { value: "20" } });
    expect(
      screen.getByRole("spinbutton", { name: "Tomas salary" }),
    ).toHaveValue(76000);
  });

  it("a salary edit commits on blur to that job's entry", () => {
    renderManager();
    const salary = screen.getByRole("spinbutton", { name: "Priya salary" });
    fireEvent.change(salary, { target: { value: "125000" } });
    fireEvent.blur(salary);
    expect(mutationCalls("salaryProfile.patchEntry")).toMatchObject([
      { id: 7, jobId: 10, fields: { salary: 125000 } },
    ]);
    // Pay moves figures on most pages, so every query refreshes.
    expect(utilsCalledPaths()).toEqual(["invalidate"]);
  });

  it('removing a job asks in a dialog named "Remove job", then removes its entry', async () => {
    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Remove Northwind from this profile",
      }),
    );
    await waitFor(() =>
      expect(mutationCalls("salaryProfile.removeEntry")).toMatchObject([
        { id: 7, jobId: 10 },
      ]),
    );
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("Remove Northwind from this profile?"),
      "Remove job",
    );
  });

  it("activating another profile writes the active-profile setting", async () => {
    renderManager();
    selectRow("Both Working");
    fireEvent.click(
      screen.getAllByRole("button", { name: /make active/i }).at(-1)!,
    );
    await waitFor(() =>
      expect(mutationCalls("salaryProfile.setActive")).toEqual([{ id: 8 }]),
    );
  });

  it("the create panel's submit (Enter, or Create) creates the profile", () => {
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    const name = screen.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Promotion" } });
    fireEvent.submit(name.closest("form")!);
    expect(mutationCalls("salaryProfile.create")).toEqual([
      { name: "Promotion", description: undefined },
    ]);
  });

  // Every two weeks from Thursday January 1, 2026: 27 checks to December 31.
  const twentySevenPaychecks = (
    answer: Partial<
      Pick<JobOption, "firstCheckEarlyYear" | "firstCheckOnTimeYear">
    >,
  ) =>
    setQuery("salaryProfile.getById", (input) => {
      const view = detail((input as { id: number }).id);
      const salaryDetails = view.salaryDetails.map((row) => ({
        ...row,
        jobOptions: row.jobOptions.map((job) => ({
          ...job,
          payPeriod: "biweekly" as const,
          anchorPayDate: job.id === 10 ? "2026-01-01" : "2026-01-08",
          ...answer,
        })),
      }));
      return { ...view, salaryDetails };
    });
  const note = "27 paychecks in 2026, not the usual 26";

  it("Pay schedule keeps the note once answered, with the answer lit so it can be changed", () => {
    twentySevenPaychecks({ firstCheckOnTimeYear: 2026 });
    const { unmount } = renderManager();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "27" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "26" }));
    expect(mutationCalls("jobs.setFirstCheckEarly")).toEqual([
      { id: 10, year: 2026, early: true },
    ]);
    unmount();

    twentySevenPaychecks({ firstCheckEarlyYear: 2026 });
    renderManager();
    expect(
      screen.getByText(
        "26 paychecks in 2026: your January 1 check was paid in December 2025",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "26" })).toBeChecked();
  });

  it("whoever can't change the answer sees the note only until it is answered", () => {
    twentySevenPaychecks({});
    const { unmount } = renderManager(true);
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "26" })).toBeNull();
    unmount();
    twentySevenPaychecks({ firstCheckOnTimeYear: 2026 });
    renderManager(true);
    expect(screen.queryByText(note)).toBeNull();
  });

  it("Pay schedule notes a year of 27 paychecks in every profile, and picking 26 saves to the job", () => {
    twentySevenPaychecks({});
    renderManager();
    expect(screen.getByText(note)).toBeInTheDocument();
    selectRow("Both Working");
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "27" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "26" }));
    expect(mutationCalls("jobs.setFirstCheckEarly")).toEqual([
      { id: 10, year: 2026, early: true },
    ]);
  });

  it("locked: read-only, no salary inputs", () => {
    renderManager(true);
    expect(screen.getByText("Priya")).toBeInTheDocument();
    expect(
      screen.queryByRole("spinbutton", { name: "Priya salary" }),
    ).toBeNull();
  });
});
