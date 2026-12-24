"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.expect = exports.test = void 0;
const playwrightBdd_1 = require("playwright-bdd");
const TestConstants_1 = require("../constants/TestConstants");
const HomePage_1 = require("../pages/HomePage");
const LoginPage_1 = require("../pages/LoginPage");
const WmppPage_1 = require("../pages/WmppPage");
const ReferralListingPage_1 = require("../pages/ReferralListingPage");
const WmppReferralDocument_1 = require("../helpers/WmppReferralDocument");
exports.test = playwrightBdd_1.test.extend({
    isolatedContext: async ({ browser }, use) => {
        const context = await browser.newContext({
            viewport: TestConstants_1.TEST_CONSTANTS.viewport,
        });
        try {
            await use(context);
        }
        finally {
            await context.close();
        }
    },
    approvedSyntheticReferralDocumentPath: async ({}, use) => {
        await use(await WmppReferralDocument_1.resolveApprovedSyntheticReferralDocumentPath());
    },
    homePage: async ({ page }, use) => {
        await use(new HomePage_1.HomePage(page));
    },
    loginPage: async ({ page }, use) => {
        await use(new LoginPage_1.LoginPage(page));
    },
    wmppPage: async ({ page }, use) => {
        await use(new WmppPage_1.WmppPage(page));
    },
    referralListingPage: async ({ page }, use) => {
        await use(new ReferralListingPage_1.ReferralListingPage(page));
    },
});
var test_2 = require("@playwright/test");
Object.defineProperty(exports, "expect", { enumerable: true, get: function () { return test_2.expect; } });
