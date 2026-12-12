import { test, expect } from "@playwright/test";
test("login defaults to Finnish and remembers English across reloads", async ({ page }) => {
  await page.route("**/api/customer-auth/session", route => route.fulfill({ status: 401, json: { error: "Not signed in" } }));
  await page.goto("/order-now/login");
  await expect(page.getByRole("heading", { name: "Kirjaudu sisään", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fi");
  await page.getByRole("combobox", { name: "Valitse kieli" }).selectOption("en");
  await expect(page.getByRole("heading", { name: "Log in", exact: true })).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Log in", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("combobox", { name: "Select language" }).selectOption("fi");
  await expect(page.getByRole("heading", { name: "Kirjaudu sisään", exact: true })).toBeVisible();
});
