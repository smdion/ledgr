import { test, expect } from "@playwright/test";
import { seedPrivacyHousehold } from "./privacy-household";

test.describe("Dashboard page", () => {
  test.beforeAll(() => {
    if (process.env.SQLITE_PATH) seedPrivacyHousehold(process.env.SQLITE_PATH);
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("domcontentloaded");
  });

  test("shows the seeded household's worth, pay, budget and savings", async ({
    page,
  }) => {
    test.skip(!process.env.SQLITE_PATH, "needs the seeded household");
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

  test("renders dashboard cards with no error", async ({ page }) => {
    // Dashboard should show card-like containers
    const body = page.locator("body");
    await expect(body).toBeVisible();

    // No error boundaries should be triggered
    const errorBoundary = page.locator('[data-testid="error-boundary"]');
    expect(await errorBoundary.count()).toBe(0);

    // No Next.js error overlays
    const errorOverlay = page.locator(
      "#__next-build-error, [data-nextjs-dialog]",
    );
    expect(await errorOverlay.count()).toBe(0);

    // Dashboard should have substantial content — cards, numbers, labels
    const bodyText = await body.innerText();
    expect(bodyText.length).toBeGreaterThan(100);

    // Should not contain crash indicators
    expect(bodyText).not.toMatch(/application error/i);
    expect(bodyText).not.toMatch(/unhandled/i);
  });

  test("all major pages are accessible from navigation", async ({ page }) => {
    const majorPages = [
      "/paycheck",
      "/budget",
      "/portfolio",
      "/retirement",
      "/networth",
      "/savings",
      "/settings",
    ];

    for (const pagePath of majorPages) {
      const response = await page.goto(pagePath);
      expect(response).not.toBeNull();
      expect(response!.status()).toBeLessThan(500);
    }
  });
});
