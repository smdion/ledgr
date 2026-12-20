import { test, expect } from "@playwright/test";
import { seedPrivacyHousehold } from "./privacy-household";

test.describe("Paycheck page flow", () => {
  test.beforeAll(() => {
    if (process.env.SQLITE_PATH) seedPrivacyHousehold(process.env.SQLITE_PATH);
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/paycheck");
    await page.waitForLoadState("domcontentloaded");
  });

  test("works out the seeded household's check and its year", async ({
    page,
  }) => {
    test.skip(!process.env.SQLITE_PATH, "needs the seeded household");
    // Only figures that hold whatever year the run is in: federal
    // withholding follows the tax year, these rates don't.
    const stub = page.locator('[data-reading="paycheck"]');
    // $91,000 ÷ 26 checks.
    await expect(stub).toContainText(/Gross pay[^$]*\$3,500\.00/, {
      timeout: 15_000,
    });
    // 6.2% and 1.45% of $3,500.
    await expect(stub).toContainText(/Social Security[^$]*-\$217\.00/);
    await expect(stub).toContainText(/Medicare[^$]*-\$50\.75/);
    // 26 checks of 217.00 + 50.75.
    await expect(page.locator("main")).toContainText(
      /Social Security \+ Medicare[^$]*\$6,961\.50/,
    );
  });

  test("paycheck page loads with no error", async ({ page }) => {
    // Wait for paycheck content to render
    await expect(page.locator("body")).toContainText(
      /salary|gross|net|deduction|paycheck|pay period|no data|not configured/i,
    );

    const bodyText = await page.locator("body").innerText();
    expect(bodyText.length).toBeGreaterThan(50);
    expect(bodyText).not.toMatch(/application error/i);
    expect(bodyText).not.toMatch(/unhandled/i);

    // Page should have navigation, headings, or interactive elements
    const elements = page.locator("h1, h2, h3, h4, button, [role='tab']");
    expect(await elements.count()).toBeGreaterThan(0);
  });

  test("navigating from paycheck to budget works", async ({ page }) => {
    await page.goto("/budget");
    await page.waitForLoadState("domcontentloaded");

    await expect(page.locator("body")).toBeVisible();
    const bodyText = await page.locator("body").innerText();
    expect(bodyText.length).toBeGreaterThan(50);
    expect(bodyText).not.toMatch(/application error/i);
  });
});
