import {test,expect} from "@playwright/test";
async function setup(page){await page.addInitScript(()=>localStorage.setItem("desidawat-language","en"));await page.route("**/api/**",async route=>{const path=new URL(route.request().url()).pathname;return route.fulfill({json:path.endsWith("forgot-password")?{message:"accepted"}:path.endsWith("reset-password")?{message:"updated"}:[]});});}
test("forgot password submits only email and displays a generic confirmation",async({page})=>{
  await setup(page);await page.goto("/order-now/forgot-password");
  await page.getByLabel("Email address").fill("test@example.com");
  const request=page.waitForRequest(r=>r.url().endsWith("/forgot-password")&&r.method()==="POST");
  await page.getByRole("button",{name:"Send reset link"}).click();
  expect((await request).postDataJSON()).toEqual({email:"test@example.com"});
  await expect(page.getByRole("status")).toContainText("If an account exists");
});
test("reset link is removed from address bar and successful reset returns to login",async({page})=>{
  await setup(page);const token="b".repeat(64);await page.goto("/order-now/reset-password#token="+token);
  await expect(page).toHaveURL(/reset-password$/);
  await page.reload();
  await expect(page.getByLabel("New password",{exact:true})).toBeVisible();
  await page.getByLabel("New password",{exact:true}).fill("test-new-password");
  await page.getByLabel("Confirm password",{exact:true}).fill("test-new-password");
  const request=page.waitForRequest(r=>r.url().endsWith("/reset-password")&&r.method()==="POST");
  await page.getByRole("button",{name:"Save new password"}).click();
  expect((await request).postDataJSON()).toEqual({token,password:"test-new-password"});
  await expect(page.getByRole("status")).toContainText("updated");
  expect(await page.evaluate(()=>window.history.state?.passwordResetToken)).toBeUndefined();
  expect(await page.evaluate(()=>sessionStorage.getItem("desiDawatCustomerToken"))).toBeNull();
  await page.getByRole("link",{name:"Request a new link"}).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("login account link stays below recovery link on desktop and mobile",async({page})=>{
  await setup(page);
  for(const width of [1280,390]) {
    await page.setViewportSize({width,height:900});await page.goto("/order-now/login");
    const forgot=page.getByRole("link",{name:"Forgot your password?",exact:true});
    const signup=page.getByRole("link",{name:"Create an account",exact:true});
    await expect(forgot).toBeVisible();await expect(signup).toBeVisible();
    const first=await forgot.boundingBox(),second=await signup.boundingBox();
    expect(second.y).toBeGreaterThan(first.y+first.height);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  }
});


test("reset survives a temporary failure and refresh",async({page})=>{
  await setup(page);
  let attempts=0;
  await page.route("**/api/customer-auth/reset-password",route=>{
    attempts++;
    return route.fulfill(attempts===1?{status:503,json:{error:"unavailable"}}:{json:{message:"updated"}});
  });
  await page.goto("/order-now/reset-password#token="+"c".repeat(64));
  for(let attempt=0;attempt<2;attempt++){
    await page.getByLabel("New password",{exact:true}).fill("test-new-password");
    await page.getByLabel("Confirm password",{exact:true}).fill("test-new-password");
    await page.getByRole("button",{name:"Save new password"}).click();
    if(attempt===0){await expect(page.getByRole("alert")).toBeVisible();await page.reload();}
  }
  await expect(page.getByRole("status")).toContainText("updated");
  expect(attempts).toBe(2);
});
