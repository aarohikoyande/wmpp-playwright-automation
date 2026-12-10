"use strict";

const { expect } = require("@playwright/test");
const { createBdd } = require("playwright-bdd");
const { test } = require("../../src/fixtures/testFixtures");
const { TestDataReader } = require("../../src/helpers/TestDataReader");
const { AccessibilityHelper } = require("../../src/utils/AccessibilityHelper");

const { Given, When, Then } = createBdd(test);
const reportsByPage = new WeakMap();

Given("I open the WMPP application sign-in page", async ({ loginPage }) => {
    const wmppData = await TestDataReader.read("test-data/wmpp.json");
    const signInUrl = new URL(wmppData.signInRoute, wmppData.baseUrl).toString();
    await loginPage.navigate(signInUrl);
    await expect.poll(() => loginPage.isApplicationSignInVisible()).toBe(true);
});

When("I scan the WMPP page using the configured WCAG criteria", async ({ page }) => {
    const scan = await AccessibilityHelper.scan(page);
    const report = await AccessibilityHelper.attachReport(page, test.info(), scan);
    reportsByPage.set(page, report);
});

Then("the accessibility report should contain no violations", async ({ page }) => {
    expect(getReport(page).violations).toEqual([]);
});

Then("the report should list the configured WCAG criteria", async ({ page }) => {
    expect(getReport(page).tags).toEqual(AccessibilityHelper.getConfiguredTags());
});

function getReport(page) {
    const report = reportsByPage.get(page);
    if (!report) {
        throw new Error("Run the accessibility scan before checking its report.");
    }
    return report;
}
