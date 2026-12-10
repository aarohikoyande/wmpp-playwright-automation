"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const TestDataReader_1 = require("../../src/helpers/TestDataReader");
const WmppCredentialReader_1 = require("../../src/helpers/WmppCredentialReader");
const AccessibilityHelper_1 = require("../../src/utils/AccessibilityHelper");

const test = testFixtures_1.test.extend({
    wmppData: async ({}, use) => {
        await use(await TestDataReader_1.TestDataReader.read("test-data/wmpp.json"));
    },
});

test.use({
    trace: "off",
    screenshot: "off",
});

function splitRouteList(value) {
    return value
        ? value.split(",").map((route) => route.trim()).filter(Boolean)
        : [];
}

async function navigateToCognito(page, loginPage, wmppData) {
    await loginPage.navigate(new URL(wmppData.signInRoute, wmppData.baseUrl).toString());
    await testFixtures_1.expect.poll(
        () => loginPage.isApplicationSignInVisible(),
    ).toBe(true);
    await loginPage.startApplicationSignIn();
    await testFixtures_1.expect(page).toHaveURL(
        new RegExp(`^${wmppData.cognitoOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        { timeout: 30_000 },
    );
}

function mfaProcessIsApproved() {
    return process.env.WMPP_MFA_METHOD_APPROVED === "true";
}

async function credentialsAvailable(role) {
    try {
        WmppCredentialReader_1.WmppCredentialReader.getCredentials(role);
        return true;
    } catch {
        return false;
    }
}

function resolveApprovedRoute(baseUrl, route) {
    if (!route) {
        return undefined;
    }
    const resolved = new URL(route, baseUrl);
    return resolved.origin === new URL(baseUrl).origin ? resolved.toString() : undefined;
}

test.describe("Phase 3A WMPP non-destructive automation", () => {
    test("WMPP-SAFE-001 application URL is reachable over HTTPS", async ({ request, wmppData }) => {
        const response = await request.get(wmppData.baseUrl, {
            maxRedirects: 5,
            failOnStatusCode: false,
        });
        testFixtures_1.expect(response.url()).toMatch(/^https:/);
        testFixtures_1.expect(response.status()).toBeGreaterThanOrEqual(200);
        testFixtures_1.expect(response.status()).toBeLessThan(400);
    });

    test("WMPP-SAFE-002 application redirects to the expected Cognito origin", async ({ page, loginPage, wmppData }) => {
        await loginPage.navigate(new URL(wmppData.signInRoute, wmppData.baseUrl).toString());
        await testFixtures_1.expect(
            page.getByRole("button", { name: "Sign In", exact: true }),
        ).toBeVisible({ timeout: 30_000 });
        await page.getByRole("button", { name: "Sign In", exact: true }).click();
        await testFixtures_1.expect(page).toHaveURL(
            new RegExp(`^${wmppData.cognitoOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
            { timeout: 30_000 },
        );
    });

    test("WMPP-SAFE-003 login page renders successfully", async ({ page, loginPage, wmppData }) => {
        await navigateToCognito(page, loginPage, wmppData);
        await testFixtures_1.expect.poll(() => loginPage.isCognitoLoginFormVisible()).toBe(true);
    });

    test("WMPP-SAFE-004 login page passes axe-core accessibility checks", async ({ page, loginPage, wmppData }, testInfo) => {
        await navigateToCognito(page, loginPage, wmppData);
        await testFixtures_1.expect.poll(() => loginPage.isCognitoLoginFormVisible()).toBe(true);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page);
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        testFixtures_1.expect(report.violations).toEqual([]);
    });

    test("WMPP-SAFE-005 invalid credentials produce an authentication error", async ({ page, loginPage, wmppData }) => {
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(
            "wmpp-safe-invalid-user@example.invalid",
            "non-production-invalid-password",
        );
        await testFixtures_1.expect(page).toHaveURL(
            new RegExp(`^${wmppData.cognitoOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        );
        await testFixtures_1.expect.poll(
            () => page.getByText(/incorrect|not authorized|invalid|does not exist/i).count(),
        ).toBeGreaterThan(0);
    });

    test("WMPP-SAFE-006 session expiry behavior is non-destructive", async ({ page, wmppPage, wmppData }) => {
        test.skip(
            process.env.WMPP_SESSION_EXPIRY_TEST_APPROVED !== "true",
            "No approved session-expiry procedure or test route is configured.",
        );
        const route = process.env.WMPP_READ_ONLY_ROUTE?.trim();
        test.skip(!route, "No approved read-only route is configured.");
        const approvedRoute = resolveApprovedRoute(wmppData.baseUrl, route);
        test.skip(!approvedRoute, "The approved route is outside the WMPP testing origin.");
        await page.context().clearCookies();
        await wmppPage.navigate(approvedRoute);
        await testFixtures_1.expect(page).toHaveURL(/amazoncognito\.com|app\.testing\.wmpp\.i2ncloud\.com/i);
    });

    test("WMPP-SAFE-007 authenticated users access permitted read-only routes", async ({ page, loginPage, wmppPage, wmppData }) => {
        const role = process.env.WMPP_READ_ONLY_ROLE?.trim();
        test.skip(!role || !(await credentialsAvailable(role)), "An approved role and credentials are not configured for read-only routes.");
        const routes = splitRouteList(process.env.WMPP_READ_ONLY_ROUTES);
        test.skip(routes.length === 0, "Approved read-only routes are not configured.");
        test.skip(!mfaProcessIsApproved(), "An approved MFA process is not configured for authenticated WMPP tests.");
        for (const route of routes) {
            test.skip(!resolveApprovedRoute(wmppData.baseUrl, route), "A configured read-only route is outside the WMPP testing origin.");
        }
        const credentials = WmppCredentialReader_1.WmppCredentialReader.getCredentials(role);
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(await wmppPage.hasMfaPrompt(), "MFA is present; this suite does not bypass MFA.");

        for (const route of routes) {
            const approvedRoute = resolveApprovedRoute(wmppData.baseUrl, route);
            await wmppPage.navigate(approvedRoute);
            await testFixtures_1.expect(page).not.toHaveURL(/amazoncognito\.com/i);
        }
    });

    test("WMPP-SAFE-008 users cannot access restricted routes", async ({ page, loginPage, wmppPage, wmppData }) => {
        const role = process.env.WMPP_RESTRICTED_ROUTE_ROLE?.trim();
        test.skip(!role || !(await credentialsAvailable(role)), "An approved role and credentials are not configured for restricted-route checks.");
        const routes = splitRouteList(process.env.WMPP_RESTRICTED_ROUTES);
        test.skip(routes.length === 0, "Approved restricted routes are not configured.");
        test.skip(!mfaProcessIsApproved(), "An approved MFA process is not configured for authenticated WMPP tests.");
        for (const route of routes) {
            test.skip(!resolveApprovedRoute(wmppData.baseUrl, route), "A configured restricted route is outside the WMPP testing origin.");
        }
        const credentials = WmppCredentialReader_1.WmppCredentialReader.getCredentials(role);
        await navigateToCognito(page, loginPage, wmppData);
        await loginPage.loginWithCognito(credentials.username, credentials.password);
        test.skip(await wmppPage.hasMfaPrompt(), "MFA is present; this suite does not bypass MFA.");

        for (const route of routes) {
            const approvedRoute = resolveApprovedRoute(wmppData.baseUrl, route);
            await wmppPage.navigate(approvedRoute);
            await testFixtures_1.expect.poll(async () => {
                const pageText = await page.locator("body").innerText();
                return /amazoncognito\.com|access denied|forbidden|unauthori/i.test(
                    `${page.url()} ${pageText}`,
                );
            }).toBe(true);
        }
    });

    for (const [role, envPrefix] of [
        ["LA", "WMPP_LA"],
        ["PROVIDER_ADMIN", "WMPP_PROVIDER_ADMIN"],
        ["OFFER_MANAGER", "WMPP_OFFER_MANAGER"],
        ["QA", "WMPP_QA"],
    ]) {
        test(`WMPP-SAFE-${role === "LA" ? "009" : role === "PROVIDER_ADMIN" ? "010" : role === "OFFER_MANAGER" ? "011" : "012"} ${wmppRoleLabel(role)} navigation is role-specific`, async ({ page, loginPage, wmppPage, wmppData }) => {
            test.skip(!(await credentialsAvailable(role)), `No approved ${role} credentials are configured.`);
            const navigationItems = splitRouteList(process.env[`${envPrefix}_NAV_ITEMS`]);
            test.skip(navigationItems.length === 0, `Approved ${role} navigation labels are not configured.`);
            test.skip(!mfaProcessIsApproved(), "An approved MFA process is not configured for authenticated WMPP tests.");
            await navigateToCognito(page, loginPage, wmppData);
            const credentials = WmppCredentialReader_1.WmppCredentialReader.getCredentials(role);
            await loginPage.loginWithCognito(credentials.username, credentials.password);
            test.skip(await wmppPage.hasMfaPrompt(), "MFA is present; this suite does not bypass MFA.");

            const labels = await wmppPage.getNavigationLabels();
            for (const item of navigationItems) {
                testFixtures_1.expect(labels).toEqual(testFixtures_1.expect.arrayContaining([item]));
            }
        });
    }
});

function wmppRoleLabel(role) {
    return {
        LA: "Local Authority (LA)",
        PROVIDER_ADMIN: "Provider Admin",
        OFFER_MANAGER: "Offer Manager",
        QA: "QA",
    }[role];
}
