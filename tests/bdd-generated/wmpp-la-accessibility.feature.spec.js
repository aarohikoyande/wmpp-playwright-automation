// Generated from: tests\features\wmpp-la-accessibility.feature
import { test } from "../../../src/fixtures/testFixtures.js";

test.describe('WMPP Local Authority accessibility', () => {

  test('WMPP application sign-in page meets the configured WCAG criteria', async ({ Given, When, Then, And, loginPage, page }) => { 
    await Given('I open the WMPP application sign-in page', null, { loginPage }); 
    await When('I scan the WMPP page using the configured WCAG criteria', null, { page }); 
    await Then('the accessibility report should contain no violations', null, { page }); 
    await And('the report should list the configured WCAG criteria', null, { page }); 
  });

  test('Authenticated LA Referral Listing page meets the configured WCAG criteria', async ({ Given, When, Then, And, baseURL, loginPage, page, referralListingPage, wmppPage }) => { 
    await Given('I open the WMPP login page', null, { loginPage }); 
    await When('I sign in with the configured LA credentials', null, { loginPage, wmppPage }); 
    await And('I navigate to the Active referrals page', null, { baseURL, referralListingPage }); 
    await Then('I should see the Referrals heading', null, { referralListingPage }); 
    await And('I should see the Saved, Active and Archived referral tabs', null, { referralListingPage }); 
    await When('I scan the WMPP page using the configured WCAG criteria', null, { page }); 
    await Then('the accessibility report should contain no violations', null, { page }); 
    await And('the report should list the configured WCAG criteria', null, { page }); 
  });

});

// == technical section ==

test.afterEach('AfterEach Hooks', ({ $runScenarioHooks, page }) => $runScenarioHooks('after', { page }));

test.use({
  $test: [({}, use) => use(test), { scope: 'test', box: true }],
  $uri: [({}, use) => use('tests\\features\\wmpp-la-accessibility.feature'), { scope: 'test', box: true }],
  $bddFileData: [({}, use) => use(bddFileData), { scope: "test", box: true }],
});

const bddFileData = [ // bdd-data-start
  {"pwTestLine":6,"pickleLine":3,"tags":[],"steps":[{"pwStepLine":7,"gherkinStepLine":4,"keywordType":"Context","textWithKeyword":"Given I open the WMPP application sign-in page","stepMatchArguments":[]},{"pwStepLine":8,"gherkinStepLine":5,"keywordType":"Action","textWithKeyword":"When I scan the WMPP page using the configured WCAG criteria","stepMatchArguments":[]},{"pwStepLine":9,"gherkinStepLine":6,"keywordType":"Outcome","textWithKeyword":"Then the accessibility report should contain no violations","stepMatchArguments":[]},{"pwStepLine":10,"gherkinStepLine":7,"keywordType":"Outcome","textWithKeyword":"And the report should list the configured WCAG criteria","stepMatchArguments":[]}]},
  {"pwTestLine":13,"pickleLine":9,"tags":[],"steps":[{"pwStepLine":14,"gherkinStepLine":10,"keywordType":"Context","textWithKeyword":"Given I open the WMPP login page","stepMatchArguments":[]},{"pwStepLine":15,"gherkinStepLine":11,"keywordType":"Action","textWithKeyword":"When I sign in with the configured LA credentials","stepMatchArguments":[]},{"pwStepLine":16,"gherkinStepLine":12,"keywordType":"Action","textWithKeyword":"And I navigate to the Active referrals page","stepMatchArguments":[]},{"pwStepLine":17,"gherkinStepLine":13,"keywordType":"Outcome","textWithKeyword":"Then I should see the Referrals heading","stepMatchArguments":[]},{"pwStepLine":18,"gherkinStepLine":14,"keywordType":"Outcome","textWithKeyword":"And I should see the Saved, Active and Archived referral tabs","stepMatchArguments":[]},{"pwStepLine":19,"gherkinStepLine":15,"keywordType":"Action","textWithKeyword":"When I scan the WMPP page using the configured WCAG criteria","stepMatchArguments":[]},{"pwStepLine":20,"gherkinStepLine":16,"keywordType":"Outcome","textWithKeyword":"Then the accessibility report should contain no violations","stepMatchArguments":[]},{"pwStepLine":21,"gherkinStepLine":17,"keywordType":"Outcome","textWithKeyword":"And the report should list the configured WCAG criteria","stepMatchArguments":[]}]},
]; // bdd-data-end