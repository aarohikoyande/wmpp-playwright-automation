"use strict";

const { expect } = require("@playwright/test");
const { createBdd } = require("playwright-bdd");
const { test } = require("../../src/fixtures/testFixtures");
const { WmppCredentialReader } = require("../../src/helpers/WmppCredentialReader");

const { Given, When, Then, AfterScenario } = createBdd(test);

const INVALID_USERNAME = "wmpp-safe-invalid-user@example.invalid";
const INVALID_PASSWORD = "non-production-invalid-password";
const COGNITO_ERROR = /incorrect|not authorized|invalid|does not exist/i;
const LA_LANDING_ROUTE = "/local-authority/referrals/active";

AfterScenario(async ({ page }) => {
    if (page.isClosed()) {
        return;
    }
    await page.evaluate(() => {
        for (const link of document.querySelectorAll("a[href]")) {
            link.removeAttribute("href");
        }
        for (const input of document.querySelectorAll("input")) {
            input.value = "";
            input.removeAttribute("value");
        }
        for (const textarea of document.querySelectorAll("textarea")) {
            textarea.value = "";
        }
        const currentUrl = new URL(window.location.href);
        if (currentUrl.search || currentUrl.hash) {
            window.history.replaceState(null, "", currentUrl.pathname);
        }
    });
});

function getLaLandingUrl(baseURL) {
    if (!baseURL) {
        throw new Error("The WMPP baseURL is not configured.");
    }
    return new URL(LA_LANDING_ROUTE, baseURL);
}

function getLaCredentials() {
    try {
        return WmppCredentialReader.getCredentials("LA");
    } catch (error) {
        if (
            error instanceof Error &&
            error.message.startsWith("Missing WMPP credential environment variable(s)")
        ) {
            test.skip(true, error.message);
        }
        throw error;
    }
}

async function openCognitoSignIn(loginPage) {
    await expect.poll(() => loginPage.isApplicationSignInVisible()).toBe(true);
    await loginPage.startApplicationSignIn();
    await expect.poll(() => loginPage.isCognitoLoginFormVisible()).toBe(true);
}

Given("I open the WMPP login page", async ({ loginPage }) => {
    await loginPage.navigate("/auth/signin");
});

When("the login page is displayed", async ({ page }) => {
    await expect(page).toHaveTitle(/WMPP|West Midlands/i);
});

Then("I should see the login heading", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Sign In", exact: true }))
        .toBeVisible();
});

When("I sign in with the configured LA credentials", async ({ loginPage, wmppPage }) => {
    const credentials = getLaCredentials();
    await openCognitoSignIn(loginPage);
    await loginPage.loginWithCognito(credentials.username, credentials.password);
    test.skip(
        await wmppPage.hasMfaPrompt(),
        "MFA challenge detected; this framework does not enter or bypass MFA codes.",
    );
    await expect.poll(() => wmppPage.isSignedIn()).toBe(true);
});

Then("I should reach the actual LA landing page", async ({ page, baseURL }) => {
    const expectedUrl = getLaLandingUrl(baseURL);
    await expect.poll(() => {
        const actualUrl = new URL(page.url());
        return actualUrl.origin === expectedUrl.origin &&
            actualUrl.pathname === expectedUrl.pathname;
    }, { timeout: 30_000 }).toBe(true);
});

Then("I should see the LA dashboard", async ({ page, baseURL }) => {
    const expectedUrl = getLaLandingUrl(baseURL);
    await expect.poll(() => {
        const actualUrl = new URL(page.url());
        return actualUrl.origin === expectedUrl.origin &&
            actualUrl.pathname === expectedUrl.pathname;
    }, { timeout: 30_000 }).toBe(true);

    await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 30_000 });
});

When("I log out of WMPP", async ({ wmppPage }) => {
    await wmppPage.logout();
});

Then("I should return to the WMPP sign-in page", async ({ page, baseURL, wmppPage }) => {
    await expect(page).toHaveURL((url) => url.pathname === "/auth/signin", {
        timeout: 30_000,
    });
    await expect(page.getByRole("heading", { name: "Sign In", exact: true }))
        .toBeVisible();

    await page.goto(getLaLandingUrl(baseURL).toString());
    await expect.poll(() => wmppPage.isSignInVisible()).toBe(true);
    await expect.poll(() => wmppPage.isSignedIn()).toBe(false);
});

When("I submit clearly invalid credentials", async ({ loginPage, wmppPage }) => {
    await openCognitoSignIn(loginPage);
    await loginPage.loginWithCognito(INVALID_USERNAME, INVALID_PASSWORD);
    test.skip(
        await wmppPage.hasMfaPrompt(),
        "Unexpected MFA challenge detected; this test does not enter or bypass MFA codes.",
    );
});

Then("I should see the authentication error", async ({ page }) => {
    await expect.poll(() => page.getByText(COGNITO_ERROR).count()).toBeGreaterThan(0);
});
