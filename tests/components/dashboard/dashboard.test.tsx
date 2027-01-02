import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  DASHBOARD_VIEW_COOKIE,
  dashboardViewOf,
  type DashboardView,
} from "@/lib/config/dashboard-view";
// Loaded here, so the stand-in the pages get after a module reset is the one `setQuery` fills.
import "@/lib/trpc";
import { setQuery } from "../trpc-mock";

// Each view stands in for its cards: this tests the page that picks between them.
vi.mock("@/components/dashboard/basic/basic-dashboard", () => ({
  BasicDashboard: () => <div data-testid="basic">Basic</div>,
}));
vi.mock("@/components/dashboard/advanced-dashboard", () => ({
  AdvancedDashboard: () => <div data-testid="advanced">Advanced</div>,
}));

vi.mock("@/components/onboarding/onboarding-wizard", () => ({
  OnboardingWizard: (props: {
    onSaveStart: () => void;
    onComplete: () => void;
  }) => (
    <div data-testid="onboarding-wizard">
      <button onClick={props.onSaveStart}>save</button>
      <button onClick={props.onComplete}>finish</button>
    </div>
  ),
}));

// Mock tRPC
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin" },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

const FIRST_VISIT = "This is the new Basic view.";
const savedInBrowser = () =>
  dashboardViewOf(
    document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${DASHBOARD_VIEW_COOKIE}=`))
      ?.split("=")[1],
  );

/** A fresh page load: the pick made since the last one is gone, the cookie isn't. */
async function open(
  savedView: DashboardView | null,
  { complete = true }: { complete?: boolean } = {},
) {
  vi.resetModules();
  setQuery("settings.getOnboardingStatus", { complete });
  const { DashboardContent } =
    await import("@/app/(dashboard)/dashboard-content");
  const ui = () => <DashboardContent savedView={savedView} />;
  const view = render(ui());
  const finishSetup = () => {
    setQuery("settings.getOnboardingStatus", { complete: true });
    view.rerender(ui());
  };
  return { ...view, finishSetup };
}

beforeEach(() => {
  user.current = { name: "Alex", role: "admin" };
  document.cookie = `${DASHBOARD_VIEW_COOKIE}=;path=/;max-age=0`;
});

describe("the Dashboard's two views", () => {
  it("opens on Basic, with the first visit's note, and loads nothing of Advanced", async () => {
    await open(null);
    expect(await screen.findByTestId("basic")).toBeInTheDocument();
    expect(screen.queryByTestId("advanced")).toBeNull();
    expect(screen.getByRole("radio", { name: "Basic" })).toBeChecked();
    expect(screen.getByRole("note")).toHaveTextContent(FIRST_VISIT);
    // Showing it isn't a pick.
    expect(savedInBrowser()).toBeNull();
  });

  it("opens on the browser's pick, without the note", async () => {
    await open("advanced");
    expect(await screen.findByTestId("advanced")).toBeInTheDocument();
    expect(screen.queryByTestId("basic")).toBeNull();
    expect(screen.queryByText(FIRST_VISIT)).toBeNull();
  });

  it.each([
    ["the switch", "radio", "Advanced", "advanced"],
    ["the switch, on the view it shows", "radio", "Basic", "basic"],
    ["the note", "button", "Use Advanced", "advanced"],
    ["the note", "button", "Keep Basic", "basic"],
  ] as const)(
    "picking on %s (%s %s) saves it in the browser and puts the note away",
    async (_where, role, name, picked) => {
      await open(null);
      fireEvent.click(screen.getByRole(role, { name }));
      expect(await screen.findByTestId(picked)).toBeInTheDocument();
      expect(screen.queryByText(FIRST_VISIT)).toBeNull();
      expect(savedInBrowser()).toBe(picked);
    },
  );

  it("a remount keeps the pick, whatever the HTML was drawn with", async () => {
    const { unmount } = await open(null);
    fireEvent.click(screen.getByRole("radio", { name: "Advanced" }));
    unmount();
    const { DashboardContent } =
      await import("@/app/(dashboard)/dashboard-content");
    render(<DashboardContent savedView={null} />);
    expect(await screen.findByTestId("advanced")).toBeInTheDocument();
  });

  it("reads a cookie it doesn't know as no pick", () => {
    expect(dashboardViewOf("compact")).toBeNull();
    expect(dashboardViewOf(undefined)).toBeNull();
  });
});

describe("setup", () => {
  it("does not show onboarding wizard when complete", async () => {
    await open(null);
    expect(screen.queryByTestId("onboarding-wizard")).toBeNull();
  });

  it("shows an admin the wizard while setup is incomplete, and no first-visit note", async () => {
    await open(null, { complete: false });
    expect(screen.getByTestId("onboarding-wizard")).toBeInTheDocument();
    expect(screen.queryByText(/can finish setting up/)).toBeNull();
    expect(screen.queryByText(FIRST_VISIT)).toBeNull();
  });

  it("keeps the wizard open for its answer once the save completes setup, until it finishes", async () => {
    const { finishSetup } = await open(null, { complete: false });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    finishSetup();
    expect(screen.getByTestId("onboarding-wizard")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "finish" }));
    await waitFor(() =>
      expect(screen.queryByTestId("onboarding-wizard")).toBeNull(),
    );
  });

  it("shows a viewer no wizard while setup is incomplete, and says who can finish it", async () => {
    user.current = { name: "Alex", role: "viewer" };
    await open(null, { complete: false });
    expect(
      screen.getByRole("heading", { name: "Dashboard" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("onboarding-wizard")).toBeNull();
    expect(
      screen.getByText("An admin can finish setting up Ledgr."),
    ).toBeInTheDocument();
  });
});
