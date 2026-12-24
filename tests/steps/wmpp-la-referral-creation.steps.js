"use strict";

const { createBdd } = require("playwright-bdd");
const { test } = require("../../src/fixtures/testFixtures");
const { CreateReferralPage } = require("../../src/pages/CreateReferralPage");

const { When, Then } = createBdd(test);

When("I click on New Referral", async ({ page }) => {
    await referralPage(page).clickNewReferral();
});

Then("the Placement details page should be displayed", async ({ page }) => {
    await referralPage(page).expectPlacementDetailsPage();
});

When("I select placement type {string}", async ({ page }, placementType) => {
    await referralPage(page).selectPlacementType(placementType);
});

Then("placement type {string} should be selected", async ({ page }, placementType) => {
    await referralPage(page).expectPlacementType(placementType);
});

When("I enter the required start date {string}", async ({ page }, date) => {
    await referralPage(page).enterRequiredStartDate(date);
});

Then("the required start date should be displayed as {string}", async ({ page }, date) => {
    await referralPage(page).expectRequiredStartDate(date);
});

When("I enter the response required by date {string}", async ({ page }, date) => {
    await referralPage(page).enterResponseRequiredByDate(date);
});

Then("the response required by date should be displayed as {string}", async ({ page }, date) => {
    await referralPage(page).expectResponseRequiredByDate(date);
});

When("I select {string} for {string}", async ({ page }, option, question) => {
    await referralPage(page).selectRadioOption(question, option);
});

Then("the sibling placement option {string} should be selected", async ({ page }, option) => {
    await referralPage(page).expectRadioOption("Is this a sibling placement?", option);
});

Then("the parent and child placement option {string} should be selected", async ({ page }, option) => {
    await referralPage(page).expectRadioOption("Is this a parent and child placement?", option);
});

Then("the preferred location option {string} should be selected", async ({ page }, option) => {
    await referralPage(page).expectRadioOption("Is there a preferred location for the placement?", option);
});

Then("the locations the placement cannot be option {string} should be selected", async ({ page }, option) => {
    await referralPage(page).expectRadioOption("Are there any locations the placement cannot be?", option);
});

When("I click Continue", async ({ page }) => {
    await referralPage(page).clickContinue();
});

Then("the Child's Details page should be displayed", async ({ page }) => {
    await referralPage(page).expectChildDetailsPage();
});

When("I enter the child's initials {string}", async ({ page }, value) => {
    await referralPage(page).enterChildInitials(value);
});

Then("the child's initials should be displayed as {string}", async ({ page }, value) => {
    await referralPage(page).expectChildInitials(value);
});

When("I enter the child's ID or reference number {string}", async ({ page }, value) => {
    await referralPage(page).enterChildReference(value);
});

Then("the child's ID or reference number should be displayed as {string}", async ({ page }, value) => {
    await referralPage(page).expectChildReference(value);
});

When("I enter the child's age {string}", async ({ page }, value) => {
    await referralPage(page).enterChildAge(value);
});

Then("the child's age should be displayed as {string}", async ({ page }, value) => {
    await referralPage(page).expectChildAge(value);
});

When("I select gender {string}", async ({ page }, value) => {
    await referralPage(page).selectChildGender(value);
});

Then("gender {string} should be selected", async ({ page }, value) => {
    await referralPage(page).expectChildGender(value);
});

When("I select ethnicity {string}", async ({ page }, value) => {
    await referralPage(page).selectChildEthnicity(value);
});

Then("ethnicity {string} should be selected", async ({ page }, value) => {
    await referralPage(page).expectChildEthnicity(value);
});

When("I select preferred language {string}", async ({ page }, value) => {
    await referralPage(page).selectPreferredLanguage(value);
});

Then("preferred language {string} should be selected", async ({ page }, value) => {
    await referralPage(page).expectPreferredLanguage(value);
});

When("I select religion {string}", async ({ page }, value) => {
    await referralPage(page).selectReligion(value);
});

Then("religion {string} should be selected", async ({ page }, value) => {
    await referralPage(page).expectReligion(value);
});

When("I select {string} for placement restrictions", async ({ page }, option) => {
    await referralPage(page).selectPlacementRestrictions(option);
});

Then("the placement restrictions option {string} should be selected", async ({ page }, option) => {
    await referralPage(page).expectPlacementRestrictions(option);
});

Then("the Child's support needs page should be displayed", async ({ page }) => {
    await referralPage(page).expectChildSupportNeedsPage();
});

When("I select the following internal reporting support needs:", async ({ page }, dataTable) => {
    await referralPage(page).selectSupportNeeds(dataTable.rows().map(([value]) => value));
});

Then("the following support needs should be selected:", async ({ page }, dataTable) => {
    await referralPage(page).expectSupportNeeds(dataTable.rows().map(([value]) => value));
});

Then("the Important referral information page should be displayed", async ({ page }) => {
    await referralPage(page).expectImportantReferralInformationPage();
});

When("I enter {string} in the Important referral information field", async ({ page }, value) => {
    await referralPage(page).enterImportantReferralInformation(value);
});

Then("the Important referral information field should contain {string}", async ({ page }, value) => {
    await referralPage(page).expectImportantReferralInformation(value);
});

Then("the Upload documents page should be displayed", async ({ page }) => {
    await referralPage(page).expectUploadDocumentsPage();
});

When("I upload the approved synthetic referral document", async ({ page, approvedSyntheticReferralDocumentPath }) => {
    await referralPage(page).uploadApprovedDocument(approvedSyntheticReferralDocumentPath);
});

Then("the document should be uploaded successfully", async ({ page }) => {
    await referralPage(page).expectDocumentUploaded();
});

Then("the uploaded documents should be displayed in the document list", async ({ page }) => {
    await referralPage(page).expectUploadedDocumentsList();
});

Then("the Select Categories page should be displayed", async ({ page }) => {
    await referralPage(page).expectSelectCategoriesPage();
});

When("I select the approved referral categories", async ({ page }) => {
    await referralPage(page).selectApprovedCategories();
});

Then("the selected referral categories should be displayed", async ({ page }) => {
    await referralPage(page).expectSelectedCategories();
});

Then("the Exclude Providers page should be displayed", async ({ page }) => {
    await referralPage(page).expectExcludeProvidersPage();
});

When("I leave all providers unselected for exclusion", async ({ page }) => {
    await referralPage(page).leaveProvidersUnselected();
});

Then("no providers should be selected for exclusion", async ({ page }) => {
    await referralPage(page).expectNoExcludedProviders();
});

When("I click Send referral", async ({ page }) => {
    // Do not execute this business-record submission without explicit authorization.
    await referralPage(page).submitReferral();
});

Then("the referral should be created successfully", async ({ page }) => {
    await referralPage(page).expectReferralCreated();
});

Then("a referral reference should be generated", async ({ page }) => {
    await referralPage(page).expectReferralReference();
});

function referralPage(page) {
    return new CreateReferralPage(page);
}
