import { test, expect } from "@playwright/test";

test("rack choices save only rack fields and labels download as single-page PNGs", async ({page}) => {
  const items=[{item_id:1,item_name:"Chickpeas",item_category:"food_item",rack_number:null},{item_id:2,item_name:"Food boxes",item_category:"packing_material",rack_number:2}];
  const writes=[];
  await page.addInitScript(()=>{sessionStorage.setItem("desiDawatAdminToken","test");localStorage.setItem("desidawat-language","en");});
  await page.route("**/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(route.request().method()==="PUT") {const data=route.request().postDataJSON();writes.push(data);return route.fulfill({json:{message:"saved"}});}
    await route.fulfill({json:path.endsWith("/admin/session")?{role:"admin"}:path.endsWith("/admin/inventory")?items:[]});
  });
  await page.goto("/admin/inventory");
  await page.getByRole("button",{name:/Rack Management/}).click();
  await page.locator("#rack-item-1").selectOption("1");
  await expect(page.getByRole("button",{name:"Download door label PNG"}).first()).toBeDisabled();
  await page.getByRole("button",{name:"Save rack selections"}).click();
  await expect(page.getByRole("status")).toContainText("Rack selections saved");
  expect(writes).toEqual([{rack_number:"1"}]);
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Download door label PNG"}).first().click();
  expect((await download).suggestedFilename()).toBe("desi-dawat-rack-1.png");
  const image=page.locator(".rack-label-preview");await expect(image).toBeVisible();
  expect(await image.evaluate(img=>[img.naturalWidth,img.naturalHeight])).toEqual([1240,1754]);
  await page.locator("#rack-item-1").selectOption("2");
  await page.getByRole("button",{name:"Save rack selections"}).click();
  await expect(page.locator(".rack-summary-card").first().getByRole("button")).toBeDisabled();
  expect(writes[1]).toEqual({rack_number:"2"});
});
