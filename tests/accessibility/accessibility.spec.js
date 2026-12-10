"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const AccessibilityHelper_1 = require("../../src/utils/AccessibilityHelper");
testFixtures_1.test.describe("Axe accessibility scans", () => {
    (0, testFixtures_1.test)("detects representative WCAG violations and reports affected elements", async ({ page, }, testInfo) => {
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Known accessibility violations</title></head>
        <body>
          <main>
            <h1>Accessibility test fixture</h1>
            <img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=">
            <button type="button"></button><button type="button"></button>
            <input id="unlabelled-field" type="text">
            <div aria-not-a-real-attribute="true">Invalid ARIA attribute</div>
            <p style="color: rgb(110, 110, 110); background-color: rgb(120, 120, 120)">
              Low contrast text
            </p>
            <a href="#details"></a>
          </main>
        </body>
      </html>
    `);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page, { tags: AccessibilityHelper_1.WCAG_TAGS });
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        const violationIds = report.violations.map((violation) => violation.id);
        (0, testFixtures_1.expect)(report.axeResults.violations).toHaveLength(report.violationCount);
        (0, testFixtures_1.expect)(report.axeResults.passes.length).toBeGreaterThan(0);
        (0, testFixtures_1.expect)(report.affectedNodeCount).toBeGreaterThan(report.violationCount);
        (0, testFixtures_1.expect)(violationIds).toEqual(testFixtures_1.expect.arrayContaining([
            "image-alt",
            "button-name",
            "label",
            "aria-valid-attr",
            "color-contrast",
            "link-name",
        ]));
        (0, testFixtures_1.expect)(Object.values(report.impactBreakdown).reduce((total, count) => total + count, 0)).toBe(report.violationCount);
        const buttonViolation = report.violations.find((violation) => violation.id === "button-name");
        (0, testFixtures_1.expect)(buttonViolation).toMatchObject({
            impact: "Critical",
            wcagCriteria: testFixtures_1.expect.arrayContaining(["4.1.2"]),
            description: testFixtures_1.expect.any(String),
            help: testFixtures_1.expect.any(String),
            helpUrl: testFixtures_1.expect.stringMatching(/^https:\/\//),
        });
        (0, testFixtures_1.expect)(buttonViolation?.suggestedRemediation.length).toBeGreaterThan(0);
        (0, testFixtures_1.expect)(buttonViolation?.nodes).toHaveLength(2);
        (0, testFixtures_1.expect)(buttonViolation?.nodes[0]).toMatchObject({
            html: testFixtures_1.expect.stringContaining("<button"),
            selectors: testFixtures_1.expect.arrayContaining([testFixtures_1.expect.stringMatching(/^button/)]),
            failureSummary: testFixtures_1.expect.any(String),
        });
    });
    (0, testFixtures_1.test)("passes a compliant local page with the configured WCAG tags", async ({ page, }, testInfo) => {
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Compliant accessibility fixture</title></head>
        <body>
          <main>
            <h1>Accessible page</h1>
            <p>Text with sufficient contrast on the default background.</p>
            <label for="name">Name</label>
            <input id="name" name="name" type="text">
            <button type="button">Save</button>
            <a href="#details">Read details</a>
            <section id="details"><h2>Details</h2></section>
          </main>
        </body>
      </html>
    `);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page, { tags: AccessibilityHelper_1.WCAG_TAGS });
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        (0, testFixtures_1.expect)(report.tags).toEqual([...AccessibilityHelper_1.WCAG_TAGS]);
        (0, testFixtures_1.expect)(report.violations).toEqual([]);
    });
});
