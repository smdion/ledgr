/**
 * The onboarding wizard's Admin step follows the server's first-run state
 * (`settings.getFirstRunState`), not local state: an install that already has
 * an admin never sees the step. It comes after the last question and before
 * setup's one save: a refused admin saves nothing and loses nothing typed, and
 * a save that fails after the admin exists is sent again alone.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import {
  holdMutation,
  mutationCalls,
  queryRefetch,
  resetTrpcMock,
  setMutationError,
  setMutationResult,
  setMutationState,
  setQuery,
  setQueryState,
  settleMutation,
  utilsCalls,
} from "./trpc-mock";

const FIRST_RUN = "settings.getFirstRunState";
const CREATE_ADMIN = "settings.createLocalAdmin";
const SAVE = "settings.saveSetup";
/** What a refetch of the first-run state answers (and then shows). */
let refetchAnswer = { adminNeeded: false };

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

const heading = (name: string) => screen.queryByRole("heading", { name });
const adminHeading = () => heading("Create Admin Account");
const peopleHeading = () => heading("Household Members");
const onComplete = vi.fn();
const renderWizard = () =>
  render(<OnboardingWizard onSaveStart={() => {}} onComplete={onComplete} />);
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Welcome to the Retirement step: Robin alone, filing single, no job and blank savings. */
function toRetirement() {
  click("Get Started");
  fireEvent.change(screen.getByPlaceholderText("Name"), {
    target: { value: "Robin" },
  });
  fireEvent.change(screen.getByPlaceholderText("Birth year"), {
    target: { value: "1984" },
  });
  click("Add Person");
  type(/^Filing status on your tax return$/, "Single");
  click("Next");
  click("Skip");
  click("Next");
  expect(heading("Retirement")).toBeInTheDocument();
}

/** On to the Admin step, with the retirement questions answered. */
function toAdmin() {
  toRetirement();
  type(/Retirement age/, "65");
  type(/Projection through age/, "93");
  click("Next");
  expect(adminHeading()).toBeInTheDocument();
}

const ADMIN = {
  setupCode: "ABCD-2345-EFGH-6789",
  name: "Robin",
  email: "robin@example.com",
  password: "Wizard-admin-pass-1",
};

function fillAdmin() {
  type("Setup code", ADMIN.setupCode);
  type("Display Name", ADMIN.name);
  type("Email", ADMIN.email);
  type("Password", ADMIN.password);
  type("Confirm Password", ADMIN.password);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetTrpcMock();
  refetchAnswer = { adminNeeded: false };
  queryRefetch(FIRST_RUN).mockImplementation(async () => {
    setQuery(FIRST_RUN, refetchAnswer);
    return { data: refetchAnswer };
  });
  setQuery("settings.getOnboardingStatus", { complete: false });
  setMutationResult(CREATE_ADMIN, { id: 1 });
});

describe("OnboardingWizard Admin step", () => {
  it("skips the Admin step when an admin exists", () => {
    setQuery(FIRST_RUN, { adminNeeded: false });
    renderWizard();
    expect(screen.getByText("Step 1 of 6")).toBeInTheDocument();
    toRetirement();
    expect(screen.getByText("Step 5 of 6")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "See your first answer" }),
    ).toBeInTheDocument();
  });

  it("asks for the admin after the last question, creates it, then saves the household", async () => {
    setQuery(FIRST_RUN, { adminNeeded: true });
    holdMutation(CREATE_ADMIN);
    renderWizard();
    expect(screen.getByText("Step 1 of 7")).toBeInTheDocument();
    toAdmin();
    expect(screen.getByText("Step 6 of 7")).toBeInTheDocument();
    click("See your first answer");
    expect(screen.getByRole("alert")).toHaveTextContent("Complete all fields");
    fillAdmin();
    click("See your first answer");
    expect(mutationCalls(CREATE_ADMIN)).toEqual([ADMIN]);
    expect(mutationCalls(SAVE)).toEqual([]);

    // What the server answers once the admin exists; the count still ends on 7.
    setQuery(FIRST_RUN, { adminNeeded: false });
    setMutationState(CREATE_ADMIN, { isSuccess: true });
    settleMutation(CREATE_ADMIN);
    await waitFor(() =>
      expect(heading("Your first answer")).toBeInTheDocument(),
    );
    expect(screen.getByText("Step 7 of 7")).toBeInTheDocument();
    expect(mutationCalls(SAVE)).toMatchObject([
      { people: [{ name: "Robin" }], retirement: {} },
    ]);
    expect(mutationCalls(CREATE_ADMIN)).toHaveLength(1);
  });

  it("with the retirement questions skipped, still asks for the admin, then ends on the Dashboard", async () => {
    setQuery(FIRST_RUN, { adminNeeded: true });
    renderWizard();
    toRetirement();
    click("Skip");
    fillAdmin();
    click("Go to Dashboard");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(mutationCalls(CREATE_ADMIN)).toHaveLength(1);
    expect(mutationCalls(SAVE)).toMatchObject([{ retirement: null }]);
  });

  it("a wrong code says so, saves nothing and keeps everything typed", async () => {
    setQuery(FIRST_RUN, { adminNeeded: true });
    refetchAnswer = { adminNeeded: true };
    setMutationError(CREATE_ADMIN, new Error("That isn't the setup code."));
    renderWizard();
    toAdmin();
    fillAdmin();
    click("See your first answer");
    expect(
      await screen.findByText("That isn't the setup code."),
    ).toBeInTheDocument();
    expect(mutationCalls(SAVE)).toEqual([]);
    expect(screen.getByLabelText("Email")).toHaveValue(ADMIN.email);
    expect(screen.getByLabelText("Password")).toHaveValue(ADMIN.password);
    // The reason stays behind: it is about the code, not the question Back opens.
    click("Back");
    expect(screen.getByLabelText(/Retirement age/)).toHaveValue(65);
    expect(
      screen.queryByText("That isn't the setup code."),
    ).not.toBeInTheDocument();
  });

  it("saves the household when the server refuses the admin because one now exists", async () => {
    // Made in another tab, or made here and its answer lost.
    setQuery(FIRST_RUN, { adminNeeded: true });
    setMutationError(
      CREATE_ADMIN,
      new Error("A local admin account already exists."),
    );
    renderWizard();
    toAdmin();
    fillAdmin();
    click("See your first answer");
    await waitFor(() =>
      expect(heading("Your first answer")).toBeInTheDocument(),
    );
    expect(screen.queryByText(/already exists/)).not.toBeInTheDocument();
    expect(mutationCalls(SAVE)).toHaveLength(1);
  });

  it("a save that fails after the admin exists goes back to the last question, and is sent again alone", async () => {
    setQuery(FIRST_RUN, { adminNeeded: true });
    holdMutation(SAVE);
    renderWizard();
    toAdmin();
    fillAdmin();
    click("See your first answer");
    await waitFor(() => expect(mutationCalls(SAVE)).toHaveLength(1));
    // What the server answers from here on.
    setQuery(FIRST_RUN, { adminNeeded: false });
    settleMutation(SAVE, { error: new Error("The database is locked") });

    expect(
      await screen.findByText("The database is locked"),
    ).toBeInTheDocument();
    await waitFor(() => expect(heading("Retirement")).toBeInTheDocument());
    expect(screen.getByLabelText(/Retirement age/)).toHaveValue(65);
    // The new admin refreshed the page, so setup knows none is needed any more.
    expect(utilsCalls("invalidate")).toHaveLength(1);

    click("See your first answer");
    settleMutation(SAVE);
    await waitFor(() =>
      expect(heading("Your first answer")).toBeInTheDocument(),
    );
    const [first, second] = mutationCalls(SAVE);
    expect(second).toEqual(first);
    expect(mutationCalls(CREATE_ADMIN)).toHaveLength(1);
  });

  it("waits for the server's answer before leaving Welcome", () => {
    setQueryState(FIRST_RUN, { isPending: true });
    renderWizard();
    click("Get Started");
    expect(
      screen.getByRole("button", { name: "Get Started" }),
    ).toBeInTheDocument();
    expect(peopleHeading()).not.toBeInTheDocument();
  });

  it("asks the server again, and never skips the Admin step, when that check failed", async () => {
    setQueryState(FIRST_RUN, { isError: true });
    refetchAnswer = { adminNeeded: true };
    renderWizard();
    click("Get Started");
    expect(
      await screen.findByText("Couldn't check your sign-in setup. Try again."),
    ).toBeInTheDocument();
    expect(peopleHeading()).not.toBeInTheDocument();
    expect(queryRefetch(FIRST_RUN)).toHaveBeenCalledTimes(1);

    click("Get Started");
    await waitFor(() => expect(peopleHeading()).toBeInTheDocument());
    expect(screen.getByText("Step 2 of 7")).toBeInTheDocument();
  });
});
