import { test, expect } from "@playwright/test";

const menu = [
  {
    item_id: 1,
    main_category: "Main Course",
    subcategory: "Paneer",
    item_name: "Shahi Paneer",
    quantity_serving: "Serves 1",
    price_eur: "12.50",
    short_information: "Creamy tomato and cashew curry.",
    image_url: null,
    is_available: 1,
  },
];

async function mockCustomerApi(page, onOrder, menuItems = menu) {
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.route("**/api/menu", (route) => route.fulfill({ json: menuItems }));
  await page.route("**/api/opening-hours", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/orders", async (route) => {
    const order = route.request().postDataJSON();
    onOrder?.(order);
    await route.fulfill({
      status: 201,
      json: {
        message: "Order saved successfully.",
        order_id: 314,
        total_amount: 12.5,
        delivery_charge_pending_manual_review: false,
      },
    });
  });
}

test("customer can review and place a takeaway order", async ({ page }) => {
  let submittedOrder;
  await mockCustomerApi(page, (order) => { submittedOrder = order; });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Shahi Paneer" })).toBeVisible();
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("button", { name: /Continue to Checkout/ }).click();
  await page.getByLabel("Full name *").fill("Aino O'Connor");
  await page.getByLabel("Phone number *").fill("+358 40 123 4567");
  await page.getByLabel("Takeaway / pickup").check();
  await page.getByRole("button", { name: "Review Order Details" }).click();
  await expect(page.getByRole("heading", { name: "Review Your Order" })).toBeVisible();
  await page.getByRole("button", { name: /Continue to Payment/ }).click();
  await page.getByRole("button", { name: /Confirm and Place Order/ }).click();

  await expect(page).toHaveURL(/order-confirmation\?order=314/);
  await expect(page.getByRole("heading", { name: "Your order has been placed" })).toBeVisible();
  expect(submittedOrder).toMatchObject({
    customer_name: "Aino O'Connor",
    customer_phone: "+358 40 123 4567",
    order_type: "takeaway",
    items: [{ item_id: 1, quantity: 1 }],
  });
});

test("customer sees validation for malformed contact details", async ({ page }) => {
  await mockCustomerApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("button", { name: /Continue to Checkout/ }).click();
  await page.getByLabel("Full name *").fill("Aino123");
  await page.getByLabel("Phone number *").fill("123");
  await page.getByLabel("Takeaway / pickup").check();
  await page.getByRole("button", { name: "Review Order Details" }).click();
  await expect(page.getByRole("alert")).toContainText("valid customer name");
});

test("customer sees a clear message when order submission fails", async ({ page }) => {
  await mockCustomerApi(page);
  await page.route("**/api/orders", (route) => route.fulfill({
    status: 503,
    json: { error: "Ordering is temporarily unavailable. Please try again." },
  }));
  await page.goto("/");
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("button", { name: /Continue to Checkout/ }).click();
  await page.getByLabel("Full name *").fill("Aino O'Connor");
  await page.getByLabel("Phone number *").fill("+358 40 123 4567");
  await page.getByLabel("Takeaway / pickup").check();
  await page.getByRole("button", { name: "Review Order Details" }).click();
  await page.getByRole("button", { name: /Continue to Payment/ }).click();
  await page.getByRole("button", { name: /Confirm and Place Order/ }).click();
  await expect(page.getByRole("alert")).toContainText("Ordering is temporarily unavailable");
  await expect(page).not.toHaveURL(/order-confirmation/);
});

test("menu and cart fit a narrow mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockCustomerApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Our menu" })).toBeVisible();
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("button", { name: /Shopping cart with 1 items/ }).click();
  await expect(page.getByRole("heading", { name: "🛒 Shopping Cart (1)" })).toBeVisible();
  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(widths.content).toBeLessThanOrEqual(widths.viewport);
});

test("legacy uploaded dish images resolve through the configured API host", async ({ page }) => {
  await mockCustomerApi(page, undefined, [{
    ...menu[0],
    image_url: "http://localhost:3001/uploads/menu-item.webp",
  }]);
  await page.goto("/");
  const dishImage = page.locator(".dish-photo");
  await expect(dishImage).toHaveAttribute("src", "http://127.0.0.1:3001/uploads/menu-item.webp");
});


test("clearing checkout date keeps the form usable", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("desidawat-language", "en"));
  await mockCustomerApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Add to cart/i }).first().click();
  await page.getByRole("button", { name: /Continue to checkout/i }).click();
  const date = page.locator('input[type="date"]');
  const originalDate = await date.inputValue();
  await date.fill("");
  await expect(page.locator(".scheduled-order-date-caption")).toHaveText("Select a date");
  await expect(date).toBeVisible();
  expect(await date.evaluate(input => input.validity.valueMissing)).toBe(true);
  await date.fill(originalDate);
  await expect(page.locator(".scheduled-order-date-caption")).not.toHaveText("Select a date");
  expect(errors).toEqual([]);
});


test("review keeps its time and expired times require reselection", async ({ page }) => {
  await page.clock.install({time:new Date("2026-12-12T16:59:00Z")});
  await page.addInitScript(() => localStorage.setItem("desidawat-language", "en"));
  await mockCustomerApi(page);
  await page.route("**/api/opening-hours", route => route.fulfill({json:[{day_key:"sat",morning_closed:1,evening_open:"16:00",evening_close:"21:00",evening_closed:0}]}));
  await page.route("**/api/delivery-quote**",route=>route.fulfill({json:{delivery_charge:2,distance_km:1}}));
  await page.goto("/");
  await page.getByRole("button", {name:/Add to cart/i}).first().click();
  await page.getByRole("button", {name:/Continue to checkout/i}).click();
  await page.locator("#customer-name").fill("Test Customer");
  await page.locator("#customer-phone").fill("+358401234567");
  await page.locator("#delivery-address").fill("Pateniementie 59 Oulu");
  await page.getByRole("button",{name:/Review Order Details/i}).click();
  const review=page.locator(".checkout-review");
  await expect(review).toBeVisible();
  const schedule=review.locator(".checkout-review-details-grid > div").last();
  const original=await schedule.textContent();
  await page.clock.fastForward(120000);
  await expect(schedule).toHaveText(original);
  let submitted=false;
  page.on("request",request=>{if(request.url().endsWith("/api/orders"))submitted=true;});
  await page.getByRole("button",{name:/Continue to confirm your order/i}).click();
  await expect(review).not.toBeVisible();
  await expect(page.locator("#checkout").getByText("Your selected time is no longer available. Please choose a new time and review your order again.",{exact:true})).toBeVisible();
  expect(submitted).toBe(false);
});


test("unverified delivery offers rates, address editing and pay-on-delivery review",async({page})=>{
 await page.clock.install({time:new Date("2026-12-12T14:00:00Z")});
 await page.addInitScript(()=>localStorage.setItem("desidawat-language","en"));
 await mockCustomerApi(page);
 await page.route("**/api/opening-hours",route=>route.fulfill({json:[{day_key:"sat",morning_closed:1,evening_open:"16:00",evening_close:"21:00",evening_closed:0}]}));
 await page.route("**/api/delivery-quote",route=>route.fulfill({status:503,json:{error:"Address unavailable"}}));
 await page.goto("/");
 await page.getByRole("button",{name:/Add to cart/i}).first().click();
 await page.getByRole("button",{name:/Continue to checkout/i}).click();
 await page.locator("#customer-name").fill("Test Customer");await page.locator("#customer-phone").fill("+358401234567");
 await page.locator("#delivery-address").fill("Unverified address Oulu");
 await page.getByRole("button",{name:"Review Order Details"}).click();
 const dialog=page.getByRole("dialog");
 await expect(dialog.getByRole("heading",{name:"Delivery charge couldn't be calculated"})).toBeVisible();
 await dialog.getByText("View delivery rates",{exact:true}).click();
 await expect(dialog.getByText(/Over 3 km and up to 7 km/)).toBeVisible();
 await dialog.getByRole("button",{name:"Edit address",exact:true}).click();
 await expect(page.locator("#delivery-address")).toBeFocused();
 await page.locator("#delivery-address").fill("Another unverified address Oulu");
 await page.getByRole("button",{name:"Review Order Details"}).click();
 await dialog.getByRole("button",{name:"Continue with Pay on delivery"}).click();
 await expect(page.locator(".checkout-review")).toBeVisible();
 await expect(page.locator(".checkout-review").getByText("Payable on delivery",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Back to Checkout"}).click();
 await expect(page.locator('input[name="online-payment-method"]:enabled')).toHaveCount(0);
 await page.getByRole("radio",{name:"Takeaway" ,exact:true}).check();
 await expect(page.locator('input[name="online-payment-method"]:enabled')).toHaveCount(4);
});


test("keyboard focus follows checkout and review transitions",async({page})=>{
 await page.clock.install({time:new Date("2026-12-12T14:00:00Z")});
 await page.addInitScript(()=>localStorage.setItem("desidawat-language","en"));await mockCustomerApi(page);
 await page.route("**/api/opening-hours",route=>route.fulfill({json:[{day_key:"sat",morning_closed:1,evening_open:"16:00",evening_close:"21:00",evening_closed:0}]}));
 await page.route("**/api/delivery-quote",route=>route.fulfill({json:{delivery_charge:2,total_amount:14.5,distance_km:1}}));
 await page.goto("/");await page.getByRole("button",{name:/Add to cart/i}).first().click();
 const checkout=page.getByRole("button",{name:/Continue to checkout/i});await checkout.focus();await page.keyboard.press("Enter");
 await expect(page.getByRole("heading",{name:"Checkout",exact:true})).toBeFocused();
 await page.keyboard.press("Tab");await expect(page.locator("#customer-name")).toBeFocused();
 await page.keyboard.type("Test Customer");await page.locator("#customer-phone").fill("+358401234567");
 await page.locator("#delivery-address").fill("Pateniementie 59 Oulu");await page.locator('input[type="date"]').fill("2026-12-19");
 const review=page.getByRole("button",{name:"Review Order Details"});await review.focus();await page.keyboard.press("Enter");
 await expect(page.getByRole("heading",{name:"Review Your Order",exact:true})).toBeFocused();
 await page.getByRole("button",{name:"Back to Checkout"}).focus();await page.keyboard.press("Enter");
 await expect(page.getByRole("heading",{name:"Checkout",exact:true})).toBeFocused();
 await page.keyboard.press("Tab");await expect(page.locator("#customer-name")).toBeFocused();
});
