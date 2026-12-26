import { test, expect } from "@playwright/test";
import { seedPrivacyHousehold } from "./privacy-household";

test.describe("Budget page", () => {
  test.beforeAll(() => {
    if (process.env.SQLITE_PATH) seedPrivacyHousehold(process.env.SQLITE_PATH);
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/budget");
    await page.waitForLoadState("domcontentloaded");
  });

  test("adds up the seeded household's month and year", async ({ page }) => {
    test.skip(!process.env.SQLITE_PATH, "needs the seeded household");
    const main = page.locator("main");
    // Two checks a month of $91,000 ÷ 26 = $3,500.
    await expect(main).toContainText(/Gross Income[^$]*\$7,000\.00/, {
      timeout: 15_000,
    });
    // Rent 1,900 + groceries 600 + car and gas 350; misc 300 is optional.
    await expect(main).toContainText(/Essential[^$]*−\$2,850\.00/);
    await expect(main).toContainText(/Discretionary[^$]*−\$300\.00/);
    await expect(main).toContainText(/Housing[^$]*\$1,900\.00/);
    // (2,850 + 300 spent + 250 saved) × 12.
    await expect(main).toContainText(
      /Total spending \+ savings: \$40,800\.00\/yr/,
    );
  });
});
