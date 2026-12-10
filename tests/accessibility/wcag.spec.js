"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testFixtures_1 = require("../../src/fixtures/testFixtures");
const AccessibilityHelper_1 = require("../../src/utils/AccessibilityHelper");
testFixtures_1.test.describe("Configurable WCAG and scoped scans", () => {
    (0, testFixtures_1.test)("scans only the selected page section with selected WCAG tags", async ({ page, }, testInfo) => {
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Section scan fixture</title></head>
        <body>
          <main>
            <section id="checkout"><button type="button"></button></section>
            <section id="outside-scan"><a href="#details"></a></section>
            <section id="details"><h2>Details</h2></section>
          </main>
        </body>
      </html>
    `);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page, {
            tags: ["wcag2a"],
            section: "#checkout",
        });
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        (0, testFixtures_1.expect)(report.tags).toEqual(["wcag2a"]);
        (0, testFixtures_1.expect)(report.section).toBe("#checkout");
        (0, testFixtures_1.expect)(report.violations.map((violation) => violation.id)).toContain("button-name");
        (0, testFixtures_1.expect)(report.violations.map((violation) => violation.id)).not.toContain("link-name");
        (0, testFixtures_1.expect)(report.violations[0].nodes).toHaveLength(1);
        (0, testFixtures_1.expect)(report.violations[0].nodes[0].selectors).toContain("button");
        (0, testFixtures_1.expect)(report.violations[0].nodes[0].html).toContain("<button");
    });
    (0, testFixtures_1.test)("excludes only explicitly justified elements and reports the reason", async ({ page, }, testInfo) => {
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Justified exclusion fixture</title></head>
        <body>
          <main>
            <h1>Host page</h1>
            <button type="button"></button>
            <aside id="vendor-widget"><a href="#"></a></aside>
          </main>
        </body>
      </html>
    `);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page, {
            tags: ["wcag2a"],
            exclusions: [
                {
                    selector: "#vendor-widget",
                    reason: "The embedded vendor widget is assessed separately by its provider; this scan covers the host page.",
                },
            ],
        });
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        const violationIds = report.violations.map((violation) => violation.id);
        (0, testFixtures_1.expect)(violationIds).toContain("button-name");
        (0, testFixtures_1.expect)(violationIds).not.toContain("link-name");
        (0, testFixtures_1.expect)(report.exclusions).toEqual([
            {
                selector: "#vendor-widget",
                reason: "The embedded vendor widget is assessed separately by its provider; this scan covers the host page.",
            },
        ]);
    });
    (0, testFixtures_1.test)("detects heading hierarchy issues with axe best-practice rules", async ({ page, }, testInfo) => {
        await page.setContent(`
      <!doctype html>
      <html lang="en">
        <head><title>Heading hierarchy fixture</title></head>
        <body>
          <main>
            <h1>Page heading</h1>
            <h3>Skipped heading level</h3>
          </main>
        </body>
      </html>
    `);
        const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page, {
            tags: ["best-practice"],
        });
        const report = await AccessibilityHelper_1.AccessibilityHelper.attachReport(page, testInfo, scan);
        (0, testFixtures_1.expect)(report.tags).toEqual(["best-practice"]);
        (0, testFixtures_1.expect)(report.violations.map((violation) => violation.id)).toContain("heading-order");
    });
});
