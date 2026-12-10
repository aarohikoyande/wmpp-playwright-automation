"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const AccessibilityHelper_1 = require("../../src/utils/AccessibilityHelper");
testFixtures_1.test.describe("Accessibility", () => {
    (0, testFixtures_1.test)("local page passes WCAG 2.0, 2.1 and 2.2 rules", async ({ page }, testInfo) => {
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Accessible page</title></head>
        <body>
          <main>
            <h1>Accessible framework fixture</h1>
            <label for="name">Name</label>
            <input id="name" name="name" type="text" />
            <button type="button">Submit</button>
          </main>
        </body>
      </html>
    `);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page);
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        (0, testFixtures_1.expect)(report.violations).toEqual([]);
    });
});
