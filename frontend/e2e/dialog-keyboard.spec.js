import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("desidawat-language", "en");
    sessionStorage.setItem("desiDawatAdminToken", "mock-admin-session");
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== "GET") throw new Error("Keyboard tests must not save data");
    const payload = path.endsWith("/admin/session") ? { valid: true }
      : path.endsWith("/menu") ? [{ item_id: 1, item_name: "Paneer | Paneer-juusto", price_eur: 9.99, is_available: 1, main_category: "Curries", allergen_codes: "A4" }]
      : path.endsWith("/allergens") ? [{ code: "A4", name_en: "Milk", name_fi: "Maito", symbol_path: "/images/allergen-icons/A4-milk.png" }]
      : path.endsWith("/admin/inventory") ? [{ item_id: 1, item_name_en: "Rice", item_category: "food_item", quantity: 2, availability: "Available" }]
      : [];
    return route.fulfill({ json: payload });
  });
});

async function checkDialog(page, trigger, open) {
  await trigger.focus();
  if (open) await open(); else await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  for (const key of ["Tab", "Shift+Tab", ...Array(18).fill("Tab"), ...Array(18).fill("Shift+Tab")]) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
}

test("dish details and allergen dialogs retain and restore keyboard focus", async ({ page }) => {
  await page.goto("/");
  await checkDialog(page, page.locator(".dish-details-button").first());
  await checkDialog(page, page.locator(".dish-allergen-code-link").first());
});

test("inventory add dialog focuses input, traps tabs and cancels without saving", async ({ page }) => {
  await page.goto("/admin/inventory");
  await page.getByRole("button", { name: /Food Items/ }).click();
  const trigger = page.getByRole("button", { name: /Add.*food item/ });
  await checkDialog(page, trigger);
});

test("search popup focuses search input and returns focus on close", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("textbox", { name: "Search menu", exact: true });
  await checkDialog(page, trigger, () => page.evaluate(() => window.dispatchEvent(new Event("open-menu-search"))));
});
