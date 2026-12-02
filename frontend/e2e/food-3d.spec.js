import { test, expect } from "@playwright/test";

const menu = [
  {
    item_id: 701,
    main_category: "Main Course",
    subcategory: "Curries",
    item_name: "Chole",
    price_eur: "6.99",
    short_information: "Chickpeas in a warmly spiced tomato curry.",
    image_url: "/images/Chole.webp",
    is_available: 1,
  },
  {
    item_id: 702,
    main_category: "Main Course",
    subcategory: "Paneer",
    item_name: "Shahi Paneer",
    price_eur: "8.99",
    short_information: "Paneer in a creamy sauce.",
    image_url: "/images/Shahi Paneer.webp",
    is_available: 1,
  },
];

async function mockMenuApi(page) {
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.route("**/api/menu", (route) => route.fulfill({ json: menu }));
  await page.route("**/api/allergens", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/opening-hours", (route) => route.fulfill({ json: [] }));
}

test("real 3D food preview follows the pointer, resets, and can be disabled", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await mockMenuApi(page);
  await page.goto("/");

  const photos = page.locator(".menu-section .dish-photo-wrap");
  await expect(photos).toHaveCount(2);
  const first = photos.nth(0);
  const second = photos.nth(1);
  await first.scrollIntoViewIfNeeded();
  const bounds = await first.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.5);

  const stage = page.locator(".food-3d-stage");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  await expect(first).toHaveClass(/food-model-active/);
  await expect(stage.locator("canvas")).toHaveCount(1);
  const leftTilt = Number(await stage.getAttribute("data-tilt-y"));

  await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height * 0.5);
  const rightTilt = Number(await stage.getAttribute("data-tilt-y"));
  expect(leftTilt).toBeLessThan(0);
  expect(rightTilt).toBeGreaterThan(0);

  await second.hover();
  await expect(second).toHaveClass(/food-model-active/);
  await expect(first).not.toHaveClass(/food-model-active/);
  await expect(stage.locator("canvas")).toHaveCount(1);

  await page.mouse.move(10, 10);
  await expect(stage).toBeHidden({ timeout: 2_000 });
  const toggle = page.getByRole("button", { name: /Turn 3D food view off/ });
  await toggle.click();
  await expect(page.getByRole("button", { name: /Turn 3D food view on/ })).toBeVisible();
  await second.hover();
  await expect(second).not.toHaveClass(/food-model-active/);
  expect(pageErrors).toEqual([]);
});

test("reduced-motion preference disables the 3D preview", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockMenuApi(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Turn 3D food view off/ })).toBeDisabled();
  const first = page.locator(".menu-section .dish-photo-wrap").first();
  await first.hover();
  await expect(first).not.toHaveClass(/food-model-active/);
  await expect(page.locator(".food-3d-stage")).toHaveCount(0);
});

test("touch opens the food model and a second tap closes it", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await mockMenuApi(page);
  await page.goto("/");
  const first = page.locator(".menu-section .dish-photo-wrap").first();
  await first.scrollIntoViewIfNeeded();
  const bounds = await first.boundingBox();
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;

  await page.touchscreen.tap(x, y);
  await expect(page.locator(".food-3d-stage")).toBeVisible({ timeout: 15_000 });
  await expect(first).toHaveClass(/food-model-active/);

  await page.touchscreen.tap(x, y);
  await expect(page.locator(".food-3d-stage")).toBeHidden({ timeout: 2_000 });
  await context.close();
});
