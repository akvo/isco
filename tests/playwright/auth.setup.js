const fs = require("fs");
const path = require("path");
const { test: setup, expect } = require("./pw");

const authFile = path.resolve(__dirname, ".auth/admin.json");

setup("authenticate as secretariat_admin", async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "Missing E2E_ADMIN_EMAIL or E2E_ADMIN_PASSWORD. Set them in environment or tests/playwright/.env.e2e."
    );
  }

  fs.mkdirSync(path.dirname(authFile), { recursive: true });

  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);

  const loginResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/user/login") && res.request().method() === "POST"
  );

  await page.locator("form button.ant-btn-primary").click();

  const loginRes = await loginResponsePromise;
  expect(
    loginRes.status(),
    "Login API should return 200 OK for secretariat_admin"
  ).toBe(200);

  await page.waitForURL(/\/(home|dashboard)/);
  await page.context().storageState({ path: authFile });
});
