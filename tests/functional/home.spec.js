"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const test_1 = require("@playwright/test");
const HomePage_1 = require("../../src/pages/HomePage");
const ConfigReader_1 = require("../../src/helpers/ConfigReader");
test_1.test.describe("Configured application home page", () => {
    (0, test_1.test)("loads successfully", async ({ page }) => {
        const homePage = new HomePage_1.HomePage(page);
        await homePage.navigate(ConfigReader_1.ConfigReader.getBaseUrl());
        await (0, test_1.expect)(page).toHaveTitle(/WMPP|Sign In/i);
    });
});
