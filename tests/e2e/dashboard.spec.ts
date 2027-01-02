import { test, expect } from "@playwright/test";
import { DASHBOARD_VIEW_COOKIE } from "@/lib/config/dashboard-view";
import { seedPrivacyHousehold } from "./privacy-household";

test.describe("Dashboard page", () => {
  test.beforeAll(() => {
    if (process.env.SQLITE_PATH) seedPrivacyHousehold(process.env.SQLITE_PATH);
  });

  test("opens on Basic, whose money left is take-home less the budget; a pick is remembered", async ({
    page,
  }) => {
    test.skip(!process.env.SQLITE_PATH, "needs the seeded household");
    await page.goto("/");
    const main = page.locator("main");
    // A $184,000 401k and $12,000 cash, nothing owed.
    await expect(main).toContainText(/\$196,000\s*net worth/, {
      timeout: 15_000,
    });
    await expect(main).toContainText("Accounts $184,000 · Cash $12,000");
    await expect(main).toContainText("Budget $3,150 a month");
    const dollarsIn = async (pattern: RegExp) => {
      const found = (await main.innerText()).match(pattern)?.[1];
      return Number(found?.replaceAll(",", ""));
    };
    const takeHome = await dollarsIn(/\$([\d,]+) a month\s+After tax/);
    const left = await dollarsIn(/\$([\d,]+) a month left/);
    expect(takeHome - 3_150).toBe(left);

    // Advanced's cards load only once it is picked, and the next visit opens on it.
    await expect(main).not.toContainText("Household Income");
    await page.getByRole("radio", { name: "Advanced" }).click();
    await expect(main).toContainText("Household Income");
    await page.reload();
    await expect(page.getByRole("radio", { name: "Advanced" })).toBeChecked();
    await expect(main).toContainText("Household Income");
  });

  test("Advanced shows the seeded household's worth, pay, budget and savings", async ({
    page,
    context,
    baseURL,
  }) => {
    test.skip(!process.env.SQLITE_PATH, "needs the seeded household");
    await context.addCookies([
      { name: DASHBOARD_VIEW_COOKIE, value: "advanced", url: baseURL! },
    ]);
    await page.goto("/");
    await page.waitForLoadState("domcontentloaded");
    const main = page.locator("main");
    // A $184,000 401k and $12,000 cash, nothing owed.
    await expect(main).toContainText(/Net Worth[^$]*\$196,000\.00/, {
      timeout: 15_000,
    });
    await expect(main).toContainText(/All accounts[^$]*\$184,000\.00/);
    await expect(main).toContainText(/Cash[^$]*\$12,000\.00/);
    await expect(main).toContainText(/Household Income[^$]*\$91,000\.00/);
    // Rent 1,900 + groceries 600 + car and gas 350, then misc 300.
    await expect(main).toContainText("$3,150.00/month");
    await expect(main).toContainText(
      "Essential $2,850.00 · Discretionary $300.00",
    );
    // A $6,000 target less the $1,500 saved.
    await expect(main).toContainText(/Car fund[^$]*\$1,500\.00/);
    await expect(main).toContainText("$4,500.00 needed");
    await expect(main).toContainText(/Monthly pool[^$]*\$250\.00\/mo/);
  });
});
