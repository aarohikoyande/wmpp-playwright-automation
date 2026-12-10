"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
testFixtures_1.test.describe("Phase 2 browser validation", () => {
    (0, testFixtures_1.test)("launches, navigates, and reports the page title and URL", async ({ isolatedContext, browserName, }) => {
        const page = await isolatedContext.newPage();
        await page.goto("https://playwright.dev/", { waitUntil: "domcontentloaded" });
        await (0, testFixtures_1.expect)(page).toHaveURL(/playwright\.dev/);
        await (0, testFixtures_1.expect)(page).toHaveTitle(/Playwright/);
        await (0, testFixtures_1.expect)(page.locator("h1").first()).toBeVisible();
        console.log(`${browserName}: ${await page.title()} - ${page.url()}`);
        await page.close();
    });
    (0, testFixtures_1.test)("keeps test contexts isolated", async ({ isolatedContext }) => {
        const page = await isolatedContext.newPage();
        await page.goto("https://playwright.dev/", { waitUntil: "domcontentloaded" });
        await page.evaluate(() => {
            sessionStorage.setItem("framework", "phase-2");
        });
        await testFixtures_1.expect
            .poll(() => page.evaluate(() => sessionStorage.getItem("framework")))
            .toBe("phase-2");
        await page.close();
    });
});
