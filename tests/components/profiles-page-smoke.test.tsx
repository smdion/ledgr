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
import type { Permission } from "@/lib/config/permissions";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls } from "./trpc-mock";

const state = vi.hoisted(() => ({
  tab: null as string | null,
  user: { name: "Alex", role: "admin", permissions: [] as string[] },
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
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => state.user,
}));

const page = seededPage(
  "e2e-b",
  async () => (await import("@/app/(dashboard)/profiles/page")).default,
);

const open = (tab: string | null, permissions?: Permission[]) => {
  state.tab = tab;
  state.user = permissions
    ? { name: "Alex", role: "viewer", permissions }
    : { name: "Alex", role: "admin", permissions: [] };
  return page.mount();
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

  it("hides the Savings tab without its permission", async () => {
    await open("savings", ["contributionProfile"]);
    expect(tabNames()).not.toContain("Savings");
    expect(screen.queryByText(/Live pool/)).toBeNull();
  });

  it.each([
    ["salary", "contributionProfile"],
    ["contributions", "contributionProfile"],
    ["savings", "savings"],
    ["retirement", "scenario"],
  ] as const)("locks %s to the %s permission", async (tab, permission) => {
    const unlock = () =>
      screen.queryAllByRole("button", {
        name: "Unlock profile editing on every page",
      }).length;
    const others: Permission[] = ["budget", "brokerage"];
    await open(tab, others);
    expect(unlock()).toBe(0);
    cleanup();
    await open(tab, [permission]);
    expect(unlock()).toBeGreaterThan(0);
  });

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

  it("shows the live pool on Savings, and Make active sends the viewed budget profile", async () => {
    const { caller } = page.household();
    const created = await caller.budget.createProfile({ name: "Later" });
    page.fresh();
    const root = await open("savings");
    expect(root.textContent).toMatch(/Live pool \(Standard\): -?\$[\d,.]+\/mo/);
    fireEvent.click(screen.getByRole("button", { name: "activate" }));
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
    const restoresShown = async (permissions?: Permission[]) => {
      page.fresh();
      localStorage.setItem("ledgr:budget:locked", "false");
      await open("contributions", permissions);
      const onEditor = restores();
      fireEvent.click(screen.getByRole("tab", { name: "Compare" }));
      return [onEditor, restores()];
    };
    try {
      expect(await restoresShown(["contributionProfile"])).toEqual([0, 0]);
      expect(
        screen.queryByRole("button", { name: "+ Add Account" }),
      ).toBeNull();
      cleanup();
      const [onEditor, onCompare] = await restoresShown();
      expect(onEditor).toBeGreaterThan(0);
      expect(onCompare).toBeGreaterThan(0);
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
