import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { signInAsBootAdmin } from "./boot-admin";

/**
 * A saved edit is still there after a reload, and a downloaded backup puts
 * it back after a later edit.
 *
 * Both write to the install, so they run as the boot admin on the booted
 * install first-run set up (the `non-demo` project), in order, and with no
 * other spec beside them: a restore replaces the whole database, so
 * scripts/ci-image-boot.sh runs that project with one worker. A DEMO_ONLY
 * server refuses every write.
 *
 * The household is first-run's invented one.
 */
const FIRST_NAME = "Avery Example";
const EDITED_NAME = "Avery Edited";
const LATER_NAME = "Avery Later";

test.describe.configure({ mode: "serial", retries: 0 });

test.describe("Edits and backups", () => {
  test.skip(
    process.env.DEMO_ONLY === "true",
    "A demo-only server refuses every write",
  );

  test.beforeEach(async ({ page }) => {
    await signInAsBootAdmin(page);
  });

  const openPeople = (page: Page) =>
    page.goto("/settings?tab=general&section=people");

  /** The People table's row for a person, matched on the whole name. */
  const personRow = (page: Page, name: string) =>
    page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name, exact: true }) });

  async function rename(page: Page, from: string, to: string) {
    await openPeople(page);
    await personRow(page, from).getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Name", { exact: true }).fill(to);
    await page.getByRole("button", { name: "Update" }).click();
    await expect(personRow(page, to)).toBeVisible();
  }

  test("an edit is still there after a reload", async ({ page }) => {
    await rename(page, FIRST_NAME, EDITED_NAME);

    await page.reload();

    await expect(personRow(page, EDITED_NAME)).toBeVisible();
    await expect(personRow(page, FIRST_NAME)).toHaveCount(0);
  });

  test("a downloaded backup restores what a later edit changed", async ({
    page,
  }) => {
    await page.goto("/versions");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Backup" }).click();
    const backup = await (await download).path();

    await rename(page, EDITED_NAME, LATER_NAME);

    await page.goto("/versions");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Import Backup" }).click();
    // A downloaded file has no extension on disk; the input takes .json.
    await (
      await chooser
    ).setFiles({
      name: "ledgr-backup.json",
      mimeType: "application/json",
      buffer: await readFile(backup),
    });
    const dialog = page.getByRole("dialog", { name: "Import Backup" });
    await dialog.getByLabel("Type IMPORT to confirm:").fill("IMPORT");
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });

    await openPeople(page);
    await expect(personRow(page, EDITED_NAME)).toBeVisible();
    await expect(personRow(page, LATER_NAME)).toHaveCount(0);
    // The restore kept the admin's sign-in.
    await page.context().clearCookies();
    await signInAsBootAdmin(page);
  });
});
