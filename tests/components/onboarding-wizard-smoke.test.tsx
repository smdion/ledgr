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
  setQuery("settings.getOnboardingStatus", { complete: false });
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
  setMutationResult("settings.createLocalAdmin", { id: 1 });
});

const saves = () => mutationCalls("settings.saveSetup");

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

const alertText = () => screen.getByRole("alert").textContent;

/** Welcome to the Savings step, with the named people and nobody's job. */
function toSavings(...names: string[]) {
  click("Get Started");
  for (const name of names) addPerson(name, "1984");
  files("Single");
  next();
  click("Skip");
  expect(screen.getByRole("heading", { name: "Savings" })).toBeInTheDocument();
}

/** Welcome to the Retirement step, with Robin alone, filing single, one job and blank savings. */
async function toRetirement() {
  click("Get Started");
  await waitFor(() =>
    expect(screen.getByText("Step 2 of 6")).toBeInTheDocument(),
  );
  addPerson("Robin", "1984");
  files("Single");
  next();
  addJob(null, "Northwind Clinic", "98000");
  next();
  next();
}

describe("first-run setup", () => {
  it("is a dialog that Escape and its backdrop don't close", () => {
    renderWizard();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("presentation"));
    expect(screen.getByRole("dialog", { name: "Set up Ledgr" })).toBeTruthy();
    expect(screen.getByText("Step 1 of 6")).toBeInTheDocument();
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
    expect(screen.getByText("Step 1 of 7")).toBeInTheDocument();
    click("Get Started");

    // Admin: created before anything about the household is asked or saved.
    expect(screen.getByText("Step 2 of 7")).toBeInTheDocument();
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

    // Savings: left blank, so none are sent.
    expect(screen.getByLabelText(/^Balance today/)).toHaveValue(null);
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
    expect(saves()).toEqual([]);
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

    expect(saves()).toEqual([
      {
        people: [
          { name: "Robin", dateOfBirth: "1984-01-01", isPrimaryUser: true },
          { name: "Sasha", dateOfBirth: "1986-01-01", isPrimaryUser: false },
        ],
        filingStatus: "MFJ",
        jobs: [
          {
            personIndex: 0,
            employerName: "Northwind Clinic",
            salary: 98000,
            payPeriod: "biweekly",
          },
          {
            personIndex: 1,
            employerName: "Harbor Schools",
            salary: 71000,
            payPeriod: "biweekly",
          },
        ],
        savings: null,
        // The blank Social Security isn't sent: it stays "not entered".
        retirement: {
          settings: {
            retirementAge: 65,
            endAge: 93,
            returnAfterRetirement: "0.07",
            annualInflation: "0.03",
          },
          retirementBudgetAmount: 60000,
        },
        taxDataSync: true,
      },
    ]);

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
    expect(saves()).toEqual([]);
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
    expect(saves()).toMatchObject([
      { retirement: { retirementBudgetAmount: undefined } },
    ]);
  });

  it("skipping Retirement saves the rest and goes to the Dashboard", async () => {
    renderWizard();
    await toRetirement();
    click("Skip");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(saves()).toMatchObject([
      { people: [{ name: "Robin" }], retirement: null },
    ]);
  });

  it("someone removed after the Income step takes their jobs with them", async () => {
    renderWizard();
    click("Get Started");
    addPerson("Robin", "1984");
    addPerson("Sasha", "1986");
    files("Single");
    next();
    addJob("0", "Northwind Clinic", "98000");
    addJob("1", "Harbor Schools", "71000");
    click("Back");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    next();
    next();
    next();
    click("Skip");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(saves()).toMatchObject([
      {
        people: [{ name: "Sasha", isPrimaryUser: true }],
        jobs: [{ personIndex: 0, employerName: "Harbor Schools" }],
      },
    ]);
  });

  it("one savings account is saved with its kind and owner, and the answer counts it", async () => {
    renderWizard();
    toSavings("Robin");
    // A household of one isn't asked whose it is.
    expect(screen.queryByLabelText("Whose account")).toBeNull();
    fill(/^Balance today/, "250000");
    fill(/^Kind of account/, "ira:taxFree");
    fill(/^Held at/, " Example Funds ");
    next();
    fill(/Retirement age/, "65");
    fill(/Projection through age/, "93");
    click("See your first answer");
    expect(
      await screen.findByText(
        /^With the \$250,000 you entered, your money runs out in 2049/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This counts only that account, and nothing you'll save from now on.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no savings entered/)).toBeNull();
    expect(saves()).toMatchObject([
      {
        savings: {
          accountType: "ira",
          taxType: "taxFree",
          institution: "Example Funds",
          ownerIndex: 0,
          balance: "250000",
        },
      },
    ]);
  });

  it("a balance needs its kind, where it's held and whose it is; a joint account has no one owner", async () => {
    renderWizard();
    toSavings("Robin", "Sasha");
    fill(/^Balance today/, "40000");
    next();
    expect(alertText()).toBe("Choose the kind of account to continue");
    fill(/^Kind of account/, "brokerage:afterTax");
    next();
    expect(alertText()).toBe("Enter where the account is held to continue");
    fill(/^Held at/, "Example Funds");
    next();
    expect(alertText()).toBe("Choose whose account it is to continue");
    fill(/^Whose account/, "joint");
    next();
    click("Skip");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(saves()).toMatchObject([
      { savings: { accountType: "brokerage", ownerIndex: null } },
    ]);
  });

  it("removing the account's owner asks again whose it is", () => {
    renderWizard();
    toSavings("Robin", "Sasha", "Avery");
    fill(/^Balance today/, "40000");
    fill(/^Kind of account/, "ira:preTax");
    fill(/^Held at/, "Example Funds");
    fill(/^Whose account/, "0");
    click("Back");
    click("Back");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    next();
    next();
    next();
    expect(alertText()).toBe("Choose whose account it is to continue");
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
    expect(saves()).toHaveLength(1);
    close();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Skip" })).toBeEnabled(),
    );
  });

  it("a failed save stays on the step and says why", async () => {
    setMutationError("settings.saveSetup", new Error("The database is locked"));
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

  it("moves on when the save was stored but its answer was lost", async () => {
    setMutationError("settings.saveSetup", new Error("Failed to fetch"));
    setQuery("settings.getOnboardingStatus", { complete: true });
    renderWizard();
    await toRetirement();
    fill(/Retirement age/, "65");
    fill(/Projection through age/, "93");
    click("See your first answer");
    expect(
      await screen.findByText(/^With no savings entered yet/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });
});
