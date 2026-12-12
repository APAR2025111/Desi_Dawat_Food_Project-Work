import {test,expect} from "@playwright/test";
async function setup(page){
 await page.addInitScript(()=>localStorage.setItem("desidawat-language","en"));
 await page.route("https://fonts.googleapis.com/**",route=>route.abort());
 await page.route("**/api/**",route=>route.fulfill({json:[]}));
}

test("footer privacy page is bilingual, readable and responsive",async({page})=>{
 await setup(page);await page.goto("/about");
 await page.locator("footer").getByRole("link",{name:"Privacy & Ordering",exact:true}).click();
 await expect(page).toHaveURL(/privacy-ordering$/);
 await expect(page.getByRole("heading",{name:"Privacy & Ordering",exact:true})).toBeVisible();
 await expect(page).toHaveTitle("Privacy & Ordering | Desi Dawat");
 await expect(page.getByRole("heading",{name:"Freshly prepared food",exact:true})).toBeVisible();
 const details=page.locator(".privacy-details");
 await details.locator("summary").focus();await page.keyboard.press("Enter");
 await expect(details.getByRole("heading",{name:"Your rights and contact"})).toBeVisible();
 await expect(page.getByText(/at least six years/)).toBeVisible();
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 }
 await page.getByRole("combobox",{name:"Select language"}).selectOption("fi");
 await expect(page.getByRole("heading",{name:"Tietosuoja ja tilaaminen",exact:true})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Tuoretta kotiruokaa",exact:true})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Freshly prepared food",exact:true})).toHaveCount(0);
});

test("registration and WhatsApp forms expose privacy before submitting",async({page})=>{
 await setup(page);const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/order-now/sign-up");
 await expect(page.locator("form").getByRole("link",{name:"Privacy & Ordering",exact:true})).toHaveAttribute("href","/privacy-ordering");
 await page.goto("/order-form");
 await expect(page.locator("form").getByRole("link",{name:"Privacy & Ordering",exact:true})).toBeVisible();
 expect(errors).toEqual([]);
});
