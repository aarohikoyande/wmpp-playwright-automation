"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const ConfigReader_1 = require("../../src/helpers/ConfigReader");
const TestDataReader_1 = require("../../src/helpers/TestDataReader");
const AuthenticationSafety_1 = require("../../src/helpers/AuthenticationSafety");
const test = testFixtures_1.test.extend({
    demoData: async ({}, use) => {
        const data = await TestDataReader_1.TestDataReader.read("test-data/the-internet-auth.json");
        const environmentVariable = `AUTH_BASE_URL_${ConfigReader_1.ConfigReader.getEnvironment().toUpperCase()}`;
        const baseUrl = process.env.AUTH_BASE_URL?.trim() ||
            process.env[environmentVariable]?.trim() ||
            data.baseUrl;
        if (!(0, AuthenticationSafety_1.isPublicDemoUrl)(baseUrl)) {
            throw new Error("Credential submission to non-demo authentication hosts is disabled in this suite.");
        }
        const username = process.env.TEST_USERNAME?.trim() || data.credentials.valid.username;
        const password = process.env.TEST_PASSWORD || data.credentials.valid.password;
        const loggedInAs = process.env.TEST_LOGGED_IN_AS?.trim() || `Logged in as ${username}`;
        await use({
            ...data,
            baseUrl,
            credentials: {
                ...data.credentials,
                valid: { username, password },
            },
            expected: {
                ...data.expected,
                loggedInAs,
            },
        });
    },
});
function applicationUrl(data, path) {
    return new URL(path, data.baseUrl).toString();
}
async function submitLogin(page, loginPage, data, username, password, synthetic = false) {
    await loginPage.navigate(applicationUrl(data, data.paths.login));
    await (0, testFixtures_1.expect)(page.getByRole("heading", { name: data.expected.loginHeading })).toBeVisible();
    const form = loginPage.usernameInput.locator("xpath=ancestor::form").first();
    if (await form.count() !== 1) {
        throw new Error("Authentication form was not found; credentials were not entered.");
    }
    const formAction = await form.evaluate((element) => element.action);
    const buttonAction = await loginPage.loginButton.evaluate((element) =>
        element.hasAttribute("formaction") ? element.formAction : element.form?.action);
    (0, AuthenticationSafety_1.assertAuthenticationTarget)({
        configuredUrl: data.baseUrl,
        currentUrl: page.url(),
        formAction,
        buttonAction,
    });
    const published = await page.locator("form#login").locator("..").locator("h4.subheader em").allTextContents();
    if (published.length !== 2) {
        throw new Error("The public demo credentials could not be verified from the login page.");
    }
    (0, AuthenticationSafety_1.assertPublicDemoInputs)({
        username,
        password,
        publishedUsername: published[0].trim(),
        publishedPassword: published[1].trim(),
        synthetic,
    });
    await loginPage.login(username, password);
}
async function expectLoginFailure(page, loginPage, data, scenario) {
    await submitLogin(page, loginPage, data, scenario.username, scenario.password, true);
    await (0, testFixtures_1.expect)(page).toHaveURL(applicationUrl(data, data.paths.login));
    await testFixtures_1.expect.poll(() => loginPage.isErrorMessageVisible()).toBe(true);
    await testFixtures_1.expect.poll(() => loginPage.getErrorMessage()).toContain(scenario.expectedMessage);
}
async function loginSuccessfully(page, loginPage, data) {
    if (!data.credentials.valid.password) {
        throw new Error("Set TEST_PASSWORD to a valid password before running successful-login tests.");
    }
    await submitLogin(page, loginPage, data, data.credentials.valid.username, data.credentials.valid.password);
    await (0, testFixtures_1.expect)(page).toHaveURL(applicationUrl(data, data.paths.secure));
}

async function logoutSuccessfully(page, loginPage, data, homePage) {
    await loginSuccessfully(page, loginPage, data);
    await homePage.logout();
    await (0, testFixtures_1.expect)(page).toHaveURL(applicationUrl(data, data.paths.login));
    await testFixtures_1.expect.poll(() => loginPage.getErrorMessage()).toContain(data.expected.logoutSuccess);
}
test.describe("The Internet demo authentication", () => {
    test.describe.configure({ retries: 1 });
    test.use({ serviceWorkers: "block" });

    test.describe("Login scenarios", () => {
        test("logs in with valid demo credentials", async ({ page, loginPage, demoData, }) => {
            await loginSuccessfully(page, loginPage, demoData);
            await testFixtures_1.expect.poll(() => loginPage.getErrorMessage()).toContain(demoData.expected.loginSuccess);
        });
        test("rejects an invalid username", async ({ page, loginPage, demoData }) => {
            await expectLoginFailure(page, loginPage, demoData, demoData.credentials.scenarios.invalidUsername);
        });
        test("rejects an invalid password", async ({ page, loginPage, demoData }) => {
            await expectLoginFailure(page, loginPage, demoData, demoData.credentials.scenarios.invalidPassword);
        });
        test("validates when both username and password are empty", async ({ page, loginPage, demoData, }) => {
            await expectLoginFailure(page, loginPage, demoData, demoData.credentials.scenarios.emptyCredentials);
        });
        test("validates an empty username", async ({ page, loginPage, demoData }) => {
            await expectLoginFailure(page, loginPage, demoData, demoData.credentials.scenarios.emptyUsername);
        });
        test("validates an empty password", async ({ page, loginPage, demoData }) => {
            await expectLoginFailure(page, loginPage, demoData, demoData.credentials.scenarios.emptyPassword);
        });
        test("shows the expected login error message", async ({ page, loginPage, demoData, }) => {
            const { invalidPassword } = demoData.credentials.scenarios;
            await submitLogin(page, loginPage, demoData, invalidPassword.username, invalidPassword.password, true);
            await testFixtures_1.expect.poll(() => loginPage.isErrorMessageVisible()).toBe(true);
            await testFixtures_1.expect.poll(() => loginPage.getErrorMessage()).toContain(invalidPassword.expectedMessage);
        });
    });
    test.describe("Dashboard and session behavior", () => {
        test("navigates to the dashboard after successful login", async ({ page, loginPage, demoData, homePage, }) => {
            await loginSuccessfully(page, loginPage, demoData);
            (0, testFixtures_1.expect)(await homePage.isDashboardVisible()).toBe(true);
        });
        test("shows the expected dashboard heading", async ({ page, loginPage, demoData, homePage, }) => {
            await loginSuccessfully(page, loginPage, demoData);
            await testFixtures_1.expect.poll(() => homePage.getPageHeading()).toBe(demoData.expected.secureHeading);
        });
        test("logs out and displays the successful logout message", async ({ page, loginPage, demoData, homePage, }) => {
            await logoutSuccessfully(page, loginPage, demoData, homePage);
        });
        test("terminates the session after logout", async ({ page, loginPage, demoData, homePage, }) => {
            await loginSuccessfully(page, loginPage, demoData);
            await homePage.logout();
            await homePage.navigate(applicationUrl(demoData, demoData.paths.secure));
            await (0, testFixtures_1.expect)(page).toHaveURL(applicationUrl(demoData, demoData.paths.login));
            await (0, testFixtures_1.expect)(page.getByRole("heading", { name: demoData.expected.loginHeading })).toBeVisible();
        });
        test("retains the authenticated session after refreshing the dashboard", async ({ page, loginPage, demoData, homePage, }) => {
            await loginSuccessfully(page, loginPage, demoData);
            await page.reload();
            await (0, testFixtures_1.expect)(page).toHaveURL(applicationUrl(demoData, demoData.paths.secure));
            await testFixtures_1.expect.poll(() => homePage.getPageHeading()).toBe(demoData.expected.secureHeading);
            await (0, testFixtures_1.expect)(page.getByText(demoData.expected.loggedInAs)).toBeVisible();
        });
    });
});
