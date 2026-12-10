"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const HomePage_1 = require("../../src/pages/HomePage");
const LoginPage_1 = require("../../src/pages/LoginPage");
testFixtures_1.test.describe("Page Object Model", () => {
    (0, testFixtures_1.test)("navigates to the home page and opens documentation", async ({ isolatedContext, }) => {
        const page = await isolatedContext.newPage();
        const homePage = new HomePage_1.HomePage(page);
        await homePage.navigate("https://playwright.dev/");
        await (0, testFixtures_1.expect)(page).toHaveTitle(/Playwright/);
        await (0, testFixtures_1.expect)(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        (0, testFixtures_1.expect)(await homePage.isNavigationVisible()).toBe(true);
        await homePage.clickNavigationItem("Docs");
        await (0, testFixtures_1.expect)(page).toHaveURL(/\/docs/);
        await page.close();
    });
    (0, testFixtures_1.test)("fills and submits a login form, then reads its validation message", async ({ isolatedContext, }) => {
        const page = await isolatedContext.newPage();
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Login</title></head>
        <body>
          <main>
            <h1>Sign in</h1>
            <form>
              <label for="username">Username</label>
              <input id="username" name="username" />
              <label for="password">Password</label>
              <input id="password" name="password" type="password" />
              <button type="submit">Log in</button>
            </form>
            <p role="alert" hidden>Invalid username or password</p>
          </main>
          <script>
            document.querySelector("form").addEventListener("submit", (event) => {
              event.preventDefault();
              document.querySelector('[role="alert"]').hidden = false;
            });
          </script>
        </body>
      </html>
    `);
        const loginPage = new LoginPage_1.LoginPage(page);
        await (0, testFixtures_1.expect)(page).toHaveTitle("Login");
        await (0, testFixtures_1.expect)(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
        (0, testFixtures_1.expect)(await loginPage.isLoginFormVisible()).toBe(true);
        await loginPage.login(process.env.TEST_USERNAME ?? "sample-user", process.env.TEST_PASSWORD ?? "sample-password");
        await testFixtures_1.expect.poll(() => loginPage.isErrorMessageVisible()).toBe(true);
        await testFixtures_1.expect.poll(() => loginPage.getErrorMessage()).toBe("Invalid username or password");
        await page.close();
    });
    (0, testFixtures_1.test)("validates the dashboard and performs logout", async ({ isolatedContext }) => {
        const page = await isolatedContext.newPage();
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Dashboard</title></head>
        <body>
          <nav aria-label="Main navigation">
            <button type="button" id="logout">Log out</button>
          </nav>
          <main><h1>Dashboard</h1></main>
          <script>
            document.querySelector("#logout").addEventListener("click", () => {
              document.querySelector("h1").textContent = "Signed out";
            });
          </script>
        </body>
      </html>
    `);
        const homePage = new HomePage_1.HomePage(page);
        (0, testFixtures_1.expect)(await homePage.isDashboardVisible()).toBe(true);
        (0, testFixtures_1.expect)(await homePage.isNavigationVisible()).toBe(true);
        await homePage.logout();
        await (0, testFixtures_1.expect)(page.getByRole("heading", { level: 1 })).toHaveText("Signed out");
        await page.close();
    });
});
