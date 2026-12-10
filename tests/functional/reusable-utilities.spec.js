"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const ConfigReader_1 = require("../../src/helpers/ConfigReader");
const ScreenshotHelper_1 = require("../../src/helpers/ScreenshotHelper");
const TestDataReader_1 = require("../../src/helpers/TestDataReader");
const HomePage_1 = require("../../src/pages/HomePage");
const LoginPage_1 = require("../../src/pages/LoginPage");
(0, testFixtures_1.test)("initializes page objects and reads reusable framework settings and data", async ({ page, homePage, loginPage, }, testInfo) => {
    (0, testFixtures_1.expect)(homePage).toBeInstanceOf(HomePage_1.HomePage);
    (0, testFixtures_1.expect)(loginPage).toBeInstanceOf(LoginPage_1.LoginPage);
    const settings = ConfigReader_1.ConfigReader.getSettings();
    (0, testFixtures_1.expect)(settings.environment).toBe(ConfigReader_1.ConfigReader.getEnvironment());
    (0, testFixtures_1.expect)(new URL(settings.baseUrl).protocol).toMatch(/^https?:$/);
    const sampleData = await TestDataReader_1.TestDataReader.read("test-data/framework-sample.json");
    await page.setContent(`
    <!doctype html>
    <html lang="en">
      <head><title>${sampleData.title}</title></head>
      <body><main><h1>${sampleData.heading}</h1></main></body>
    </html>
  `);
    await (0, testFixtures_1.expect)(page).toHaveTitle(sampleData.title);
    await (0, testFixtures_1.expect)(page.getByRole("heading", { level: 1 })).toHaveText(sampleData.heading);
    (0, testFixtures_1.expect)(await homePage.getPageHeading()).toBe(sampleData.heading);
    const screenshotPath = await ScreenshotHelper_1.ScreenshotHelper.capture(page, testInfo, {
        name: "phase-4-fixture-sample",
        fullPage: true,
    });
    (0, testFixtures_1.expect)(screenshotPath).toContain("test-results");
    (0, testFixtures_1.expect)((await (0, promises_1.stat)(screenshotPath)).size).toBeGreaterThan(0);
    await (0, testFixtures_1.expect)(TestDataReader_1.TestDataReader.read("test-data/missing-sample.json")).rejects.toThrow("was not found");
    const invalidDataPath = (0, node_path_1.join)((0, node_path_1.dirname)(screenshotPath), "invalid-test-data.json");
    await (0, promises_1.writeFile)(invalidDataPath, '{"invalid": }', "utf8");
    try {
        await (0, testFixtures_1.expect)(TestDataReader_1.TestDataReader.read(invalidDataPath)).rejects.toThrow("contains invalid JSON");
    }
    finally {
        await (0, promises_1.rm)(invalidDataPath, { force: true });
    }
});
