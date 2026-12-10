"use strict";

const { expect } = require("@playwright/test");
const { createBdd } = require("playwright-bdd");
const { test } = require("../../src/fixtures/testFixtures");

const { When, Then } = createBdd(test);

When("I navigate to the Active referrals page", async ({ baseURL, referralListingPage }) => {
    await referralListingPage.navigateToActive(baseURL);
});

Then("I should see the Referrals heading", async ({ referralListingPage }) => {
    await expect.poll(() => referralListingPage.isHeadingVisible()).toBe(true);
});

Then("I should see the Saved, Active and Archived referral tabs", async ({ referralListingPage }) => {
    await expect.poll(() => referralListingPage.getVisibleTabNames()).toEqual([
        "Saved",
        "Active",
        "Archived",
    ]);
});

When("I select the {string} referral tab", async ({ referralListingPage }, tabName) => {
    await referralListingPage.clickTab(tabName);
});

Then("the referral route should be {string} with the {string} tab selected", async (
    { referralListingPage },
    expectedRoute,
    expectedTab,
) => {
    await expect.poll(
        () => referralListingPage.getCurrentRouteAndSelectedTab(),
    ).toEqual({
        route: expectedRoute,
        selectedTab: expectedTab,
    });
    if (expectedTab === "Active") {
        await expect.poll(
            () => referralListingPage.isTabSelected(expectedTab),
        ).toBe(true);
    }
});
