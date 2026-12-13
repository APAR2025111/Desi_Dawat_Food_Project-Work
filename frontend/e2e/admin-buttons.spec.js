import { test, expect } from "@playwright/test";
const item = { item_id: 7, item_name: "Chole", main_category: "Curries", price_eur: 6.99, is_available: 1 };
const order = { order_id: 12, receipt_number: 12, customer_name: "Test Customer", customer_phone: "+358401234567", order_type: "takeaway", preferred_time: "19:00", payment_method: "pay_on_delivery", order_status: "completed", total_amount: 6.99, items: [{ ...item, quantity: 1, unit_price: 6.99, line_total: 6.99 }] };
async function setup(page) {
  await page.addInitScript(() => { sessionStorage.setItem("desiDawatAdminToken", "test-admin-token"); localStorage.setItem("desidawat-language", "en"); });
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    let json = [];
    if (path.endsWith("/admin/session")) json = { role: "admin" };
    else if (path.endsWith("/admin/orders")) json = {orders:[order],live:[],total:1,totalPages:1,summary:{}};
    else if (path.endsWith("/menu")) json = [item];
    else if (path.includes("surprise-reward") && path.endsWith("/dishes")) json = { items: [item] };
    else if (path.includes("settings")) json = {};
    await route.fulfill({ json });
  });
}
test("all nine dashboard section links open without runtime errors", async ({ page }) => {
  await setup(page);
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/admin");
  const links = await page.locator(".admin-dashboard-tile").evaluateAll(nodes => nodes.map(node => ({ href: node.getAttribute("href"), title: node.querySelector("h3").textContent })));
  expect(links).toHaveLength(9);
  for (const link of links) {
    await page.goto("/admin");
    await page.locator(`.admin-dashboard-tile[href="${link.href}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${link.href}$`));
    await expect(page.getByRole("heading").first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});
test("history edit opens visible editor and both additional discount choices", async ({ page }) => {
  await setup(page); await page.goto("/admin/reports");
  await page.getByRole("button", { name: /Order History/ }).click();
  await page.getByRole("button", { name: "Edit receipt", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Edit saved receipt #12" })).toBeVisible();
  await page.getByLabel("Additional seller discount").selectOption("percent");
  await page.getByLabel("Additional discount value").fill("5");
  await page.getByLabel("Additional seller discount").selectOption("flat");
  await expect(page.getByLabel("Additional discount value")).toHaveValue("");
});

test("menu add and close buttons open and close the editor", async ({ page }) => {
  await setup(page); await page.goto("/admin/menu");
  await page.getByRole("button", { name: "Add New Menu Item" }).click();
  await expect(page.locator("#menu-item-editor")).toBeVisible();
  await page.locator("#menu-item-editor").getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator("#menu-item-editor")).not.toBeVisible();
});
test("Other Flyers cards expand exclusively and preserve download controls", async ({ page }) => {
  await setup(page); await page.goto("/admin/flyers");
  await page.locator(".flyer-other-flyers > summary").click();
  const cards=page.locator(".other-flyer-tool-card");
  await expect(cards).toHaveCount(4);
  await expect(page.locator(".flyer-tool-panel:visible")).toHaveCount(0);
  await page.locator("#other-flyer-card-self-check").click();
  await expect(page.locator('#other-flyer-self-check input[type="month"]')).toBeVisible();
  await page.locator("#other-flyer-card-letterhead").click();
  await expect(page.locator(".flyer-tool-panel:visible")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Print blank letterhead", exact:true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create community flyer PNG", exact:true })).toBeVisible();
  await page.locator(".other-flyer-quick-actions").getByRole("button", { name: "QR Codes", exact:true }).click();
  const downloads = page.locator("#other-flyer-qr .flyer-qr-code-download");
  await expect(downloads).toHaveCount(5);
  for (const name of ["Download Google Reviews", "Download Join WhatsApp Group", "Download Payment QR", "Download Online Order Form", "Download Logo"]) {
    const link = downloads.filter({ hasText: name });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("download", /.+/);
    const href = await link.getAttribute("href");
    expect(href).toBeTruthy();
    const response = await page.request.get(href);
    expect(response.ok(), `${name} asset should be available`).toBeTruthy();
    expect(response.headers()["content-type"]).toMatch(/^image\//);
  }
  await expect(page.locator(".flyer-tool-panel:visible")).toHaveCount(1);
  await page.locator("#other-flyer-card-day-special").click();
  await expect(page.getByRole("button", { name: "Select an item", exact:true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add new item", exact:true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate Today's Special PDF", exact:true })).toBeVisible();
  await page.locator("#other-flyer-card-day-special").click();
  await expect(page.locator(".flyer-tool-panel:visible")).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  await expect(cards.first()).toBeVisible();
  expect(await page.locator('.other-flyer-card-grid').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(1);
});


test("paid receipt correction asks for reason and password and displays linked balance",async({page})=>{
 await setup(page);
 const paid={...order,payment_method:"stripe",payment_status:"paid",items:[{...order.items[0],order_item_id:70}]};
 let saved,corrections=[];
 await page.route("**/api/admin/orders**",async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith("/corrections"))return route.fulfill({json:corrections});
  if(path.endsWith("/edit")){
   saved=route.request().postDataJSON();
   corrections=[{correction_id:91,order_id:12,created_at:"2026-12-12T12:00:00Z",reason:saved.correction_reason,corrected_amount:13.98,balance_due:6.99}];
   return route.fulfill({json:{correction:corrections[0]}});
  }
  return route.fulfill({json:{orders:[paid],live:[],total:1,totalPages:1,summary:{}}});
 });
 await page.goto("/admin/reports");
 await page.getByRole("button",{name:/Order History/}).click();
 await page.getByRole("button",{name:"Edit receipt",exact:true}).click();
 const editor=page.locator(".manual-receipt-editor");
 await expect(editor.getByLabel("Payment method")).toBeDisabled();
 await editor.getByLabel("Correction reason *").fill("Correcting item quantity");
 await editor.getByLabel("Admin password (required for item or amount changes)").fill("test-password");
 await editor.getByLabel("Receipt quantity of Chole").fill("2");
 await editor.getByRole("button",{name:"Save receipt edits"}).click();
 await expect(page.getByRole("button",{name:"Open correction PDF"})).toBeVisible();
 await expect(page.getByText(/Additional payment due: EUR 6.99/)).toBeVisible();
 expect(saved).toMatchObject({payment_method:"stripe",admin_password:"test-password",correction_reason:"Correcting item quantity",items:[{order_item_id:70,quantity:2}]});
 await expect(editor).not.toBeVisible();
});


test("cancel keeps an order in history with the same number",async({page})=>{
 await setup(page);let cancelled=false,deleted=false;
 page.on("dialog",dialog=>dialog.accept());
 await page.route("**/api/admin/orders**",async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()==="DELETE")deleted=true;
  if(path.endsWith("/status")){
   expect(request.postDataJSON()).toEqual({order_status:"cancelled"});cancelled=true;
   return route.fulfill({json:{order_id:12,order_status:"cancelled"}});
  }
  return route.fulfill({json:{orders:[{...order,order_status:cancelled?"cancelled":"pending"}],live:[],total:1,pages:1,summary:{}}});
 });
 await page.goto("/admin/reports");
 await page.getByRole("button",{name:/Order History/}).click();
 await page.getByRole("button",{name:"Cancel order",exact:true}).click();
 await expect(page.getByRole("button",{name:"Cancel order",exact:true})).toBeDisabled();
 await expect(page.getByText("Order #12 cancelled. Its number and history are preserved.",{exact:true})).toBeVisible();
 expect(cancelled).toBe(true);expect(deleted).toBe(false);
 await page.reload();await page.getByRole("button",{name:/Order History/}).click();
 await expect(page.getByRole("button",{name:"Cancel order",exact:true})).toBeDisabled();
 await expect(page.getByRole("button",{name:"Edit receipt",exact:true})).toBeVisible();
});


test("kitchen shows today's preorders and overdue work by scheduled time",async({page})=>{
 await page.clock.install({time:new Date("2026-12-12T12:00:00Z")});await setup(page);
 const live=[
  {...order,order_id:101,receipt_number:101,customer_name:"Today preorder",created_at:"2026-12-11T12:00:00Z",scheduled_date:"2026-12-12",preferred_time:"19:30:00",order_status:"pending"},
  {...order,order_id:102,receipt_number:102,customer_name:"Overdue customer",created_at:"2026-12-10T12:00:00Z",scheduled_date:"2026-12-11",preferred_time:"19:00:00",order_status:"preparing"},
  {...order,order_id:103,customer_name:"Tomorrow customer",created_at:"2026-12-12T12:00:00Z",scheduled_date:"2026-12-13",order_status:"pending"},
  {...order,order_id:104,customer_name:"Old completed",created_at:"2026-12-11T12:00:00Z",scheduled_date:"2026-12-11",order_status:"completed"},
  {...order,order_id:105,customer_name:"Cancelled customer",scheduled_date:"2026-12-12",order_status:"cancelled"}
 ];
 await page.route("**/api/admin/orders**",route=>route.fulfill({json:{orders:live,live,total:5,pages:1,summary:{}}}));
 await page.goto("/admin/reports");
 const board=page.locator(".live-order-board");
 await expect(board.getByText("Today preorder",{exact:true})).toBeVisible();
 await expect(board.getByText("Overdue customer",{exact:true})).toBeVisible();
 await expect(board.getByText("Tomorrow customer",{exact:true})).toHaveCount(0);
 await expect(board.getByText("Old completed",{exact:true})).toHaveCount(0);
 await expect(board.getByText("Cancelled customer",{exact:true})).toHaveCount(0);
 await expect(board.getByText("Scheduled: 2026-12-12 19:30",{exact:true})).toBeVisible();
 await expect(board.getByText("Overdue - unfinished order from an earlier day",{exact:true})).toBeVisible();
});
