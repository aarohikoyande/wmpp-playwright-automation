"use strict";
Object.defineProperty(exports, "__esModule", { value: true });

const testFixtures_1 = require("../../src/fixtures/testFixtures");
const TestDataReader_1 = require("../../src/helpers/TestDataReader");
const WmppCredentialReader_1 = require("../../src/helpers/WmppCredentialReader");

const test = testFixtures_1.test.extend({
    wmppData: async ({}, use) => {
        await use(await TestDataReader_1.TestDataReader.read("test-data/wmpp.json"));
    },
});

test.use({
    trace: "off",
    screenshot: "off",
});

function mfaMethodIsApproved() {
    return process.env.WMPP_MFA_METHOD_APPROVED?.trim() === "true";
}

function navigationItems(value) {
    return value
        ? value.split(",").map((item) => item.trim()).filter(Boolean)
        : [];
}

async function navigateToCognito(page, loginPage, wmppData) {
    await loginPage.navigate(
        new URL(wmppData.signInRoute, wmppData.baseUrl).toString(),
    );
    await testFixtures_1.expect.poll(
        () => loginPage.isApplicationSignInVisible(),
    ).toBe(true);
    await loginPage.startApplicationSignIn();
    await testFixtures_1.expect(page).toHaveURL(
        new RegExp(`^${wmppData.cognitoOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        { timeout: 30_000 },
    );
    await testFixtures_1.expect.poll(
        () => loginPage.isCognitoLoginFormVisible(),
    ).toBe(true);
}

function getLaCredentials() {
    return WmppCredentialReader_1.WmppCredentialReader.getCredentials("LA");
}

test.describe("WMPP Local Authority authentication", () => {
    test("WMPP-LA-SMOKE-001: Login page loads", async ({ page }) => {
        const response = await page.goto("/auth/signin");
        await testFixtures_1.expect(response).not.toBeNull();
        await testFixtures_1.expect(response.ok()).toBe(true);
        await testFixtures_1.expect(page).toHaveTitle(/WMPP|West Midlands/i);
    });

    test("WMPP-LA-AUTH-001 login page loads successfully", async ({ page, loginPage, wmppData }) => {
        await loginPage.navigate(
            new URL(wmppData.signInRoute, wmppData.baseUrl).toString(),
        );
        await testFixtures_1.expect(page).toHaveTitle(/WMPP|West Midlands/i);
        await testFixtures_1.expect.poll(
            () => loginPage.isApplicationSignInVisible(),
        ).toBe(true);
    });

    test("WMPP-LA-AUTH-002 LA user can enter username and password", async ({ page, loginPage, wmppPage, wmppData }) => {
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.cognitoUsernameInput.fill(credentials.username);
        await loginPage.cognitoPasswordInput.fill(credentials.password);
        await testFixtures_1.expect(loginPage.cognitoUsernameInput).not.toBeEmpty();
        await testFixtures_1.expect(loginPage.cognitoPasswordInput).not.toBeEmpty();
        test.skip(
            await wmppPage.hasMfaPrompt(),
            "MFA challenge detected; the suite does not enter or bypass MFA.",
        );
    });

    test("WMPP-LA-AUTH-003 submit LA login credentials", async ({ page, loginPage, wmppPage, wmppData }) => {
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(
            await wmppPage.hasMfaPrompt(),
            "MFA challenge detected; the suite does not enter or bypass MFA.",
        );
    });

    test("WMPP-LA-AUTH-004 handle MFA only through approved authentication method", async ({ page, wmppPage, loginPage, wmppData }) => {
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(
            !(await wmppPage.hasMfaPrompt()),
            "No MFA prompt was detected; no MFA automation was required.",
        );
        test.skip(
            true,
            "MFA prompt detected. Complete it only through the externally approved authentication method; automation does not enter MFA codes.",
        );
    });

    test("WMPP-LA-AUTH-005 verify successful LA authentication", async ({ page, loginPage, wmppPage, wmppData }) => {
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(
            await wmppPage.hasMfaPrompt(),
            "MFA challenge detected; the suite does not enter or bypass MFA.",
        );
        await testFixtures_1.expect(page).not.toHaveURL(/amazoncognito\.com/i, {
            timeout: 30_000,
        });
        await testFixtures_1.expect(page).toHaveURL(
            /^https:\/\/app\.testing\.wmpp\.i2ncloud\.com\//,
            { timeout: 30_000 },
        );
    });

    test("WMPP-LA-AUTH-006 verify redirect to authenticated WMPP landing page", async ({ page, loginPage, wmppPage, wmppData }) => {
        const landingRoute = process.env.WMPP_LA_LANDING_ROUTE?.trim();
        test.skip(!landingRoute, "Approved LA landing route is not configured.");
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        const resolvedLanding = new URL(landingRoute, wmppData.baseUrl);
        test.skip(
            resolvedLanding.origin !== new URL(wmppData.baseUrl).origin,
            "Configured LA landing route is outside the WMPP testing origin.",
        );
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(
            await wmppPage.hasMfaPrompt(),
            "MFA challenge detected; the suite does not enter or bypass MFA.",
        );
        await testFixtures_1.expect(page).toHaveURL(
            resolvedLanding.toString(),
            { timeout: 30_000 },
        );
    });

    test("WMPP-LA-AUTH-007 verify LA-specific navigation or dashboard", async ({ page, loginPage, wmppPage, wmppData }) => {
        const approvedNavigation = navigationItems(
            process.env.WMPP_LA_NAV_ITEMS,
        );
        test.skip(
            approvedNavigation.length === 0,
            "Approved LA navigation labels are not configured.",
        );
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(
            await wmppPage.hasMfaPrompt(),
            "MFA challenge detected; the suite does not enter or bypass MFA.",
        );
        const labels = await wmppPage.getNavigationLabels();
        for (const item of approvedNavigation) {
            testFixtures_1.expect(labels).toEqual(
                testFixtures_1.expect.arrayContaining([item]),
            );
        }
    });

    test("WMPP-LA-AUTH-008 verify logout functionality, if supported", async ({ page, loginPage, wmppPage, wmppData }) => {
        const logoutSelector = process.env.WMPP_LA_LOGOUT_SELECTOR?.trim();
        test.skip(
            !logoutSelector,
            "Verified LA logout selector is not configured.",
        );
        test.skip(
            !mfaMethodIsApproved(),
            "WMPP MFA method is not marked as approved.",
        );
        let credentials;
        try {
            credentials = getLaCredentials();
        } catch (error) {
            test.skip(true, error instanceof Error ? error.message : "LA credentials are unavailable.");
        }
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(
            await wmppPage.hasMfaPrompt(),
            "MFA challenge detected; the suite does not enter or bypass MFA.",
        );
        await page.locator(logoutSelector).click();
        await testFixtures_1.expect(page).toHaveURL(
            /^https:\/\/app\.testing\.wmpp\.i2ncloud\.com\/auth\/signin/,
            { timeout: 30_000 },
        );
    });
});
