import { test, expect } from "@playwright/test";
import { DASHBOARD_ROUTES } from "./dashboard-routes";
import { useOwnRateLimitBucket } from "./rate-limit-bucket";

/** What an error boundary or a crashed render shows (app/(dashboard)/error.tsx,
 *  ui/error-boundary.tsx, Next's own page). */
const CRASH_TEXT = /Something went wrong|Application error/i;

// Every route loads: a good response, its main area, no crashed section and
// no uncaught page error. The methodology and help pages are static.
test.describe("every route", () => {
  useOwnRateLimitBucket(test, "routes");

  const routes = [
    ...DASHBOARD_ROUTES,
    "/retirement/methodology",
    "/retirement/accumulation-methodology",
    "/retirement/decumulation-methodology",
    "/benchmarks/methodology",
    "/help",
  ];
  for (const route of routes)
    test(`${route} loads with no error`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const response = await page.goto(route);
      expect(response?.status()).toBeLessThan(400);
      await expect(page.getByRole("main")).toBeVisible({ timeout: 30_000 });
      await page.waitForLoadState("networkidle");
      await expect(page.locator("body")).not.toContainText(CRASH_TEXT);
      expect(
        await page.locator("#__next-build-error, [data-nextjs-dialog]").count(),
      ).toBe(0);
      expect(errors).toEqual([]);
    });
});
