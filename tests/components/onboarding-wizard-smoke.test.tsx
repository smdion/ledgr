/**
 * First-run setup end to end on mocked procedures: the household first, one
 * save after the last question, then the first answer. The Admin step's
 * server-driven behavior is covered by onboarding-wizard.test.tsx.
 *
 * An invented household walks every step on a fresh install that still
 * needs an admin: Robin and Sasha, one job each, then the save.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationError,
  setMutationResult,
  setQuery,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

const onComplete = vi.fn();
const onSaveStart = vi.fn();
const VERDICT = "projection.readings.getPlanVerdict";
const MARK = "Social Security not entered for Robin and Sasha";

const renderWizard = (demoAvailable = false) =>
  render(
    <OnboardingWizard
      onSaveStart={onSaveStart}
      onComplete={onComplete}
      demoAvailable={demoAvailable}
    />,
  );

beforeEach(() => {
  resetTrpcMock();
  onComplete.mockClear();
  onSaveStart.mockClear();
  setQuery("settings.getFirstRunState", { adminNeeded: false });
  // A fresh install has one baseline Salary Profile with no entries.
  setQuery("salaryProfile.list", [{ id: 1, name: "Baseline", salaries: {} }]);
  setQuery(VERDICT, {
    baseline: {
      holds: false,
      failure: {
        year: 2049,
        label: "2049 (Robin 65, Sasha 63)",
        reason: "depleted",
      },
      endYear: 2077,
    },
    notes: [MARK],
  });
  let nextPersonId = 41;
  setMutationResult("people.create", () => ({ id: nextPersonId++ }));
  let nextJobId = 51;
  setMutationResult("jobs.create", () => ({ id: nextJobId++ }));
  setMutationResult("settings.createLocalAdmin", { id: 1 });
  setMutationResult("retirement.retirementSettings.upsert", { profileId: 7 });
});

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const next = () => click("Next");
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function addPerson(name: string, birthYear: string) {
  fireEvent.change(screen.getByPlaceholderText("Name"), {
    target: { value: name },
  });
  fireEvent.change(screen.getByPlaceholderText("Birth year"), {
    target: { value: birthYear },
  });
  click(/add person/i);
}

function addJob(personIndex: string | null, employer: string, salary: string) {
  if (personIndex !== null)
    fireEvent.change(screen.getAllByRole("combobox")[0]!, {
      target: { value: personIndex },
    });
  fireEvent.change(screen.getByPlaceholderText("Employer name"), {
    target: { value: employer },
  });
  fireEvent.change(screen.getByPlaceholderText("Annual salary"), {
    target: { value: salary },
  });
  click(/add job/i);
}

const files = (status: string) =>
  fill(/^Filing status on your tax return$/, status);

/** Welcome to the Retirement step, with Robin alone, filing single, and one job. */
async function toRetirement() {
  click("Get Started");
  await waitFor(() =>
    expect(screen.getByText("Step 2 of 5")).toBeInTheDocument(),
  );
  addPerson("Robin", "1984");
  files("Single");
  next();
  addJob(null, "Northwind Clinic", "98000");
  next();
}

describe("first-run setup", () => {
  it("is a dialog that Escape and its backdrop don't close", () => {
    renderWizard();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("presentation"));
    expect(screen.getByRole("dialog", { name: "Set up Ledgr" })).toBeTruthy();
    expect(screen.getByText("Step 1 of 5")).toBeInTheDocument();
  });

  it("offers the demo only where it can run, once an admin exists", () => {
    const { unmount } = renderWizard();
    expect(screen.queryByRole("link", { name: /demo/ })).toBeNull();
    unmount();
    setQuery("settings.getFirstRunState", { adminNeeded: true });
    const needed = renderWizard(true);
    expect(screen.queryByRole("link", { name: /demo/ })).toBeNull();
    needed.unmount();
    setQuery("settings.getFirstRunState", { adminNeeded: false });
    renderWizard(true);
    expect(screen.getByRole("link", { name: /demo/ })).toHaveAttribute(
      "href",
      "/demo",
    );
  });

  it("asks the household, pay and retirement, saves once, and ends on the first answer", async () => {
    setQuery("settings.getFirstRunState", { adminNeeded: true });
    const { container } = renderWizard();
    expect(screen.getByText("Step 1 of 6")).toBeInTheDocument();
    click("Get Started");

    // Admin: created before anything about the household is asked or saved.
    expect(screen.getByText("Step 2 of 6")).toBeInTheDocument();
    const [name, email, password, confirm] = Array.from(
      container.querySelectorAll("input:not([type=file])"),
    );
    fireEvent.change(name!, { target: { value: "Robin" } });
    fireEvent.change(email!, { target: { value: "robin@example.com" } });
    fireEvent.change(password!, { target: { value: "Smoke-admin-pass-1" } });
    fireEvent.change(confirm!, { target: { value: "Smoke-admin-pass-1" } });
    next();

    // People: can't continue empty, nor without a filing status.
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Household Members" }),
      ).toBeInTheDocument(),
    );
    expect(mutationCalls("settings.createLocalAdmin")).toHaveLength(1);
    next();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    addPerson("Robin", "1984");
    addPerson("Sasha", "1986");
    next();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose how your household files its tax return to continue",
    );
    files("MFJ");
    next();

    addJob("0", "Northwind Clinic", "98000");
    addJob("1", "Harbor Schools", "71000");
    next();

    // Retirement: no amount is filled in for them.
    expect(
      screen.getByRole("heading", { name: "Retirement" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Retirement budget/)).toHaveValue(null);
    expect(screen.getByLabelText(/Social Security/)).toHaveValue(null);
    fill(/Retirement age/, "65");
    fill(/Projection through age/, "93");
    fill(/Retirement budget/, "60000");
    expect(onSaveStart).not.toHaveBeenCalled();
    expect(mutationCalls("people.create")).toEqual([]);
    click("See your first answer");

    expect(
      await screen.findByText(
        "With no savings entered yet, your money runs out in 2049 (Robin 65, Sasha 63).",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(MARK)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Add a portfolio snapshot/ }),
    ).toHaveAttribute("href", "/portfolio");
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(onSaveStart).toHaveBeenCalledTimes(1);

    expect(mutationCalls("settings.appSettings.upsert")).toEqual([
      { key: "tax_filing_status", value: "MFJ" },
    ]);
    expect(mutationCalls("people.create")).toMatchObject([
      { name: "Robin", dateOfBirth: expect.stringMatching(/^1984/) },
      { name: "Sasha", dateOfBirth: expect.stringMatching(/^1986/) },
    ]);
    expect(mutationCalls("jobs.create")).toMatchObject([
      { personId: 41, employerName: "Northwind Clinic" },
      { personId: 42, employerName: "Harbor Schools" },
    ]);
    // Salaries go into the baseline Salary Profile, one entry per new job,
    // each its own patch (the profile's other entries stay as stored).
    expect(mutationCalls("salaryProfile.patchEntry")).toEqual([
      { id: 1, jobId: 51, fields: expect.objectContaining({ salary: 98000 }) },
      { id: 1, jobId: 52, fields: expect.objectContaining({ salary: 71000 }) },
    ]);
    expect(mutationCalls("salaryProfile.update")).toEqual([]);
    // The blank Social Security isn't sent: it stays "not entered".
    expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([
      {
        personId: 41,
        retirementAge: 65,
        endAge: 93,
        returnAfterRetirement: "0.07",
        annualInflation: "0.03",
      },
    ]);
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([
      { id: 7, retirementBudgetAmount: 60000 },
    ]);
    expect(mutationCalls("settings.taxDataSync.setEnabled")).toEqual([
      { enabled: true },
    ]);
    expect(mutationCalls("settings.completeOnboarding")).toHaveLength(1);

    expect(onComplete).not.toHaveBeenCalled();
    click("Go to Dashboard");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
  });

  it("checks the retirement answers before anything is saved", async () => {
    renderWizard();
    await toRetirement();
    click("See your first answer");
    expect(screen.getByRole("alert")).toHaveTextContent(/Enter the retirement/);
    fill(/Retirement age/, "65");
    fill(/Projection through age/, "60");
    click("See your first answer");
    expect(screen.getByRole("alert")).toHaveTextContent(/above the retirement/);
    expect(mutationCalls("people.create")).toEqual([]);
  });

  it("without a Retirement budget, the answer says what it needs", async () => {
    setQuery(VERDICT, {
      baseline: { absent: "notConfigured", why: "no_retirement_budget" },
      notes: [],
    });
    renderWizard();
    await toRetirement();
    fill(/Retirement age/, "65");
    fill(/Projection through age/, "93");
    click("See your first answer");
    expect(
      await screen.findByRole("link", { name: "Set the amount" }),
    ).toBeInTheDocument();
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([]);
  });

  it("skipping Retirement saves the rest and goes to the Dashboard", async () => {
    renderWizard();
    await toRetirement();
    click("Skip");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(mutationCalls("people.create")).toHaveLength(1);
    expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([]);
    expect(mutationCalls("settings.completeOnboarding")).toHaveLength(1);
  });

  it("keeps its buttons off until the Dashboard has closed it, so nothing saves twice", async () => {
    let close = () => {};
    onComplete.mockImplementationOnce(
      () => new Promise<void>((resolve) => (close = resolve)),
    );
    renderWizard();
    await toRetirement();
    click("Skip");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Skip" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    click("Skip");
    expect(mutationCalls("people.create")).toHaveLength(1);
    close();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Skip" })).toBeEnabled(),
    );
  });

  it("a failed save stays on the step and says why", async () => {
    setMutationError("people.create", new Error("The database is locked"));
    renderWizard();
    await toRetirement();
    fill(/Retirement age/, "65");
    fill(/Projection through age/, "93");
    click("See your first answer");
    expect(
      await screen.findByText("The database is locked"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Retirement" }),
    ).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("each new job's W-4 box starts from the filing status the household gave", async () => {
    renderWizard();
    await toRetirement();
    click("Skip");
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mutationCalls("salaryProfile.patchEntry")).toEqual([
      {
        id: 1,
        jobId: 51,
        fields: expect.objectContaining({ w4FilingStatus: "Single" }),
      },
    ]);
  });
});
