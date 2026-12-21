"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const test_1 = require("@playwright/test");
const HomePage_1 = require("../../src/pages/HomePage");
const ConfigReader_1 = require("../../src/helpers/ConfigReader");
test_1.test.describe("Configured application home page", () => {
    (0, test_1.test)("loads successfully", async ({ page }) => {
        const homePage = new HomePage_1.HomePage(page);
        const baseUrl = ConfigReader_1.ConfigReader.getBaseUrl();
        await homePage.navigate(baseUrl);
        const expectedTitle = new URL(baseUrl).origin === "https://playwright.dev"
            ? /Playwright/i
            : /WMPP|Sign In/i;
        await (0, test_1.expect)(page).toHaveTitle(expectedTitle);
    });
});
