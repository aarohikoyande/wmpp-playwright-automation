"use strict";

const { test, expect } = require("../../src/fixtures/testFixtures");
const { TestDataReader } = require("../../src/helpers/TestDataReader");
const { WmppCredentialReader } = require("../../src/helpers/WmppCredentialReader");

const wmppTest = test.extend({
    wmppData: async ({}, use) => {
        await use(await TestDataReader.read("test-data/wmpp.json"));
    },
});

wmppTest.use({
    trace: "off",
    screenshot: "off",
});

wmppTest.describe("WMPP Local Authority referral listing foundation", () => {
    wmppTest(
        "WMPP-LA-REF-FOUNDATION-001 LA Active referrals page loads and exposes tabs",
        async ({ page, loginPage, wmppPage, referralListingPage, wmppData }) => {
            wmppTest.skip(
                process.env.WMPP_MFA_METHOD_APPROVED?.trim() !== "true",
                "WMPP MFA method is not marked as approved.",
            );

            let credentials;
            try {
                credentials = WmppCredentialReader.getCredentials("LA");
            } catch (error) {
                wmppTest.skip(
                    true,
                    error instanceof Error ? error.message : "LA credentials are unavailable.",
                );
            }

            await loginPage.navigate(
                new URL(wmppData.signInRoute, wmppData.baseUrl).toString(),
            );
            await expect.poll(
                () => loginPage.isApplicationSignInVisible(),
            ).toBe(true);
            await loginPage.startApplicationSignIn();
            await expect(page).toHaveURL(
                new RegExp(
                    `^${wmppData.cognitoOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
                ),
                { timeout: 30_000 },
            );
            await expect.poll(
                () => loginPage.isCognitoLoginFormVisible(),
            ).toBe(true);

            await loginPage.loginWithCognito(
                credentials.username,
                credentials.password,
            );
            wmppTest.skip(
                await wmppPage.hasMfaPrompt(),
                "MFA challenge detected; the suite does not enter or bypass MFA.",
            );

            await referralListingPage.navigateToActive(wmppData.baseUrl);
            await expect(page).toHaveURL(
                /^https:\/\/app\.testing\.wmpp\.i2ncloud\.com\/local-authority\/referrals\/active$/,
                { timeout: 30_000 },
            );
            await expect.poll(
                () => referralListingPage.isLoaded(),
            ).toBe(true);

            await expect.poll(
                () => referralListingPage.getVisibleTabNames(),
            ).toEqual(["Saved", "Active", "Archived"]);
        },
    );
});
