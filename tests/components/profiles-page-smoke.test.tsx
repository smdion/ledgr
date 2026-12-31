/**
 * Smoke test for the Profiles page: its tabs, the one padlock and who may use it, the Savings
 * tab's live pool, who sees account setup, and one mutation (Make active on the Savings tab).
 * Mounts page.tsx itself.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Role } from "@/lib/config/roles";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls, utilsCalledPaths } from "./trpc-mock";

const state = vi.hoisted(() => ({
  tab: null as string | null,
  replace: vi.fn(),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
  useSearchParams: () =>
    new URLSearchParams(state.tab ? { tab: state.tab } : {}),
  usePathname: () => "/profiles",
}));

const page = seededPage(
  "e2e-b",
  async () => (await import("@/app/(dashboard)/profiles/page")).default,
);

const open = (tab: string | null, role: Role = "admin") => {
  state.tab = tab;
  return page.mount({ role });
};
const tabNames = () =>
  screen.getAllByRole("tab").map((t) => t.textContent?.trim());
const selectedTab = () =>
  screen.getByRole("tab", { selected: true }).textContent;

beforeEach(() => {
  localStorage.clear();
  state.replace.mockClear();
});

describe("Profiles page", () => {
  it("opens on Salary with every tab in order, and a tab click changes the URL", async () => {
    await open(null);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Profiles",
    );
    expect(tabNames()).toEqual([
      "Salary",
      "Contributions",
      "Savings",
      "Retirement",
      "What-If",
      "Plans",
    ]);
    expect(selectedTab()).toBe("Salary");
    fireEvent.click(screen.getByRole("tab", { name: "Plans" }));
    expect(state.replace).toHaveBeenCalledWith("/profiles?tab=plans", {
      scroll: false,
    });
  });

  it("shows a viewer the Savings tab, with nothing to change on it", async () => {
    const root = await open("savings", "viewer");
    expect(selectedTab()).toBe("Savings");
    expect(root.textContent).toMatch(/Live pool/);
    expect(
      within(root)
        .queryAllByRole("spinbutton")
        .filter((input) => !input.matches(":disabled")),
    ).toEqual([]);
  });

  it.each(["salary", "contributions", "savings", "retirement"])(
    "unlocks %s only for an admin",
    async (tab) => {
      const unlock = () =>
        screen.queryAllByRole("button", {
          name: "Unlock profile editing on every page",
        }).length;
      await open(tab, "viewer");
      expect(unlock()).toBe(0);
      cleanup();
      await open(tab);
      expect(unlock()).toBeGreaterThan(0);
    },
  );

  it.each(["whatif", "plans"])("shows no page padlock on %s", async (tab) => {
    await open(tab);
    const bar = screen.getAllByRole("tablist")[0]!.parentElement!;
    expect(
      within(bar).queryByRole("button", {
        name: "Unlock profile editing on every page",
      }),
    ).toBeNull();
  });

  it("keeps the padlock's state in the browser", async () => {
    await open("salary");
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Unlock profile editing on every page",
      })[0]!,
    );
    expect(localStorage.getItem("ledgr:budget:locked")).toBe("false");
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Lock profile editing on every page",
      })[0]!,
    );
    expect(localStorage.getItem("ledgr:budget:locked")).toBe("true");
  });

  it("What-If says no Salary Profile is active, not that there are no jobs", async () => {
    const { caller, ids } = page.household();
    await caller.salaryProfile.setActive({ id: null });
    page.fresh();
    try {
      await open("whatif");
      expect(
        screen.getAllByText(
          "No Salary Profile is active, so there is no pay to preview.",
        ),
      ).toHaveLength(2);
      expect(screen.queryByText("No active jobs to preview.")).toBeNull();
    } finally {
      await caller.salaryProfile.setActive({ id: ids.salaryProfile! });
      page.fresh();
    }
  });

  it("shows the live pool on Savings, and Make active sends the viewed budget profile", async () => {
    const { caller } = page.household();
    const created = await caller.budget.createProfile({ name: "Later" });
    page.fresh();
    const root = await open("savings");
    expect(root.textContent).toMatch(/Live pool \(Standard\): -?\$[\d,.]+\/mo/);
    fireEvent.click(screen.getByRole("button", { name: "make active" }));
    expect(mutationCalls("budget.setActiveProfile")).toEqual([
      { id: created.id },
    ]);
  });

  it("shows account setup on Contributions to an admin only", async () => {
    const { caller } = page.household();
    const [account] = await caller.contribution.accounts.list();
    await caller.contribution.accounts.setActive({
      id: account!.id,
      isActive: false,
    });
    const restores = () =>
      screen.queryAllByRole("button", { name: "Restore as funding target" })
        .length;
    /** The unlocked Contributions tab: [Restore on the editor, on Compare]. */
    const restoresShown = async (role: Role) => {
      page.fresh();
      localStorage.setItem("ledgr:budget:locked", "false");
      await open("contributions", role);
      const onEditor = restores();
      fireEvent.click(screen.getByRole("tab", { name: "Compare" }));
      return [onEditor, restores()];
    };
    try {
      expect(await restoresShown("viewer")).toEqual([0, 0]);
      expect(
        screen.queryByRole("button", { name: "+ Add Account" }),
      ).toBeNull();
      cleanup();
      const [onEditor, onCompare] = await restoresShown("admin");
      expect(onEditor).toBeGreaterThan(0);
      expect(onCompare).toBeGreaterThan(0);
      fireEvent.click(
        screen.getAllByRole("button", {
          name: "Restore as funding target",
        })[0]!,
      );
      expect(utilsCalledPaths()).toEqual(["invalidate"]);
      fireEvent.click(screen.getByRole("button", { name: "+ Add Account" }));
      const panel = screen.getByRole("dialog", {
        name: "Add Contribution Account",
      });
      expect(
        within(panel).getByText("+ New", { selector: "button" }),
      ).toBeInTheDocument();
    } finally {
      await caller.contribution.accounts.setActive({
        id: account!.id,
        isActive: true,
      });
      page.fresh();
    }
  });
});
