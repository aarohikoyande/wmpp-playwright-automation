// Generated from: tests\features\wmpp-la-referral-listing.feature
import { test } from "../../../src/fixtures/testFixtures.js";

test.describe('WMPP Local Authority referral listing navigation', () => {

  test('Select the Active referrals tab', { tag: ['@zephyr_WPB_T315'] }, async ({ Given, When, Then, And, baseURL, loginPage, referralListingPage, wmppPage }) => { 
    await Given('I open the WMPP login page', null, { loginPage }); 
    await When('I sign in with the configured LA credentials', null, { loginPage, wmppPage }); 
    await And('I navigate to the Active referrals page', null, { baseURL, referralListingPage }); 
    await Then('I should see the Referrals heading', null, { referralListingPage }); 
    await And('I should see the Saved, Active and Archived referral tabs', null, { referralListingPage }); 
    await When('I select the "Active" referral tab', null, { referralListingPage }); 
    await Then('the referral route should be "/local-authority/referrals/active" with the "Active" tab selected', null, { referralListingPage }); 
  });

  test('Select the Saved referrals tab', async ({ Given, When, Then, And, baseURL, loginPage, referralListingPage, wmppPage }) => { 
    await Given('I open the WMPP login page', null, { loginPage }); 
    await When('I sign in with the configured LA credentials', null, { loginPage, wmppPage }); 
    await And('I navigate to the Active referrals page', null, { baseURL, referralListingPage }); 
    await Then('I should see the Referrals heading', null, { referralListingPage }); 
    await And('I should see the Saved, Active and Archived referral tabs', null, { referralListingPage }); 
    await When('I select the "Saved" referral tab', null, { referralListingPage }); 
    await Then('the referral route should be "/local-authority/referrals/saved" with the "Saved" tab selected', null, { referralListingPage }); 
  });

  test('Select the Archived referrals tab', async ({ Given, When, Then, And, baseURL, loginPage, referralListingPage, wmppPage }) => { 
    await Given('I open the WMPP login page', null, { loginPage }); 
    await When('I sign in with the configured LA credentials', null, { loginPage, wmppPage }); 
    await And('I navigate to the Active referrals page', null, { baseURL, referralListingPage }); 
    await Then('I should see the Referrals heading', null, { referralListingPage }); 
    await And('I should see the Saved, Active and Archived referral tabs', null, { referralListingPage }); 
    await When('I select the "Archived" referral tab', null, { referralListingPage }); 
    await Then('the referral route should be "/local-authority/referrals/archived" with the "Archived" tab selected', null, { referralListingPage }); 
  });

});

// == technical section ==

test.afterEach('AfterEach Hooks', ({ $runScenarioHooks, page }) => $runScenarioHooks('after', { page }));

test.use({
  $test: [({}, use) => use(test), { scope: 'test', box: true }],
  $uri: [({}, use) => use('tests\\features\\wmpp-la-referral-listing.feature'), { scope: 'test', box: true }],
  $bddFileData: [({}, use) => use(bddFileData), { scope: "test", box: true }],
});

const bddFileData = [ // bdd-data-start
  {"pwTestLine":6,"pickleLine":4,"tags":["@zephyr_WPB_T315"],"steps":[{"pwStepLine":7,"gherkinStepLine":5,"keywordType":"Context","textWithKeyword":"Given I open the WMPP login page","stepMatchArguments":[]},{"pwStepLine":8,"gherkinStepLine":6,"keywordType":"Action","textWithKeyword":"When I sign in with the configured LA credentials","stepMatchArguments":[]},{"pwStepLine":9,"gherkinStepLine":7,"keywordType":"Action","textWithKeyword":"And I navigate to the Active referrals page","stepMatchArguments":[]},{"pwStepLine":10,"gherkinStepLine":8,"keywordType":"Outcome","textWithKeyword":"Then I should see the Referrals heading","stepMatchArguments":[]},{"pwStepLine":11,"gherkinStepLine":9,"keywordType":"Outcome","textWithKeyword":"And I should see the Saved, Active and Archived referral tabs","stepMatchArguments":[]},{"pwStepLine":12,"gherkinStepLine":10,"keywordType":"Action","textWithKeyword":"When I select the \"Active\" referral tab","stepMatchArguments":[{"group":{"start":13,"value":"\"Active\"","children":[{"start":14,"value":"Active","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"}]},{"pwStepLine":13,"gherkinStepLine":11,"keywordType":"Outcome","textWithKeyword":"Then the referral route should be \"/local-authority/referrals/active\" with the \"Active\" tab selected","stepMatchArguments":[{"group":{"start":29,"value":"\"/local-authority/referrals/active\"","children":[{"start":30,"value":"/local-authority/referrals/active","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"},{"group":{"start":74,"value":"\"Active\"","children":[{"start":75,"value":"Active","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"}]}]},
  {"pwTestLine":16,"pickleLine":13,"tags":[],"steps":[{"pwStepLine":17,"gherkinStepLine":14,"keywordType":"Context","textWithKeyword":"Given I open the WMPP login page","stepMatchArguments":[]},{"pwStepLine":18,"gherkinStepLine":15,"keywordType":"Action","textWithKeyword":"When I sign in with the configured LA credentials","stepMatchArguments":[]},{"pwStepLine":19,"gherkinStepLine":16,"keywordType":"Action","textWithKeyword":"And I navigate to the Active referrals page","stepMatchArguments":[]},{"pwStepLine":20,"gherkinStepLine":17,"keywordType":"Outcome","textWithKeyword":"Then I should see the Referrals heading","stepMatchArguments":[]},{"pwStepLine":21,"gherkinStepLine":18,"keywordType":"Outcome","textWithKeyword":"And I should see the Saved, Active and Archived referral tabs","stepMatchArguments":[]},{"pwStepLine":22,"gherkinStepLine":19,"keywordType":"Action","textWithKeyword":"When I select the \"Saved\" referral tab","stepMatchArguments":[{"group":{"start":13,"value":"\"Saved\"","children":[{"start":14,"value":"Saved","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"}]},{"pwStepLine":23,"gherkinStepLine":20,"keywordType":"Outcome","textWithKeyword":"Then the referral route should be \"/local-authority/referrals/saved\" with the \"Saved\" tab selected","stepMatchArguments":[{"group":{"start":29,"value":"\"/local-authority/referrals/saved\"","children":[{"start":30,"value":"/local-authority/referrals/saved","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"},{"group":{"start":73,"value":"\"Saved\"","children":[{"start":74,"value":"Saved","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"}]}]},
  {"pwTestLine":26,"pickleLine":22,"tags":[],"steps":[{"pwStepLine":27,"gherkinStepLine":23,"keywordType":"Context","textWithKeyword":"Given I open the WMPP login page","stepMatchArguments":[]},{"pwStepLine":28,"gherkinStepLine":24,"keywordType":"Action","textWithKeyword":"When I sign in with the configured LA credentials","stepMatchArguments":[]},{"pwStepLine":29,"gherkinStepLine":25,"keywordType":"Action","textWithKeyword":"And I navigate to the Active referrals page","stepMatchArguments":[]},{"pwStepLine":30,"gherkinStepLine":26,"keywordType":"Outcome","textWithKeyword":"Then I should see the Referrals heading","stepMatchArguments":[]},{"pwStepLine":31,"gherkinStepLine":27,"keywordType":"Outcome","textWithKeyword":"And I should see the Saved, Active and Archived referral tabs","stepMatchArguments":[]},{"pwStepLine":32,"gherkinStepLine":28,"keywordType":"Action","textWithKeyword":"When I select the \"Archived\" referral tab","stepMatchArguments":[{"group":{"start":13,"value":"\"Archived\"","children":[{"start":14,"value":"Archived","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"}]},{"pwStepLine":33,"gherkinStepLine":29,"keywordType":"Outcome","textWithKeyword":"Then the referral route should be \"/local-authority/referrals/archived\" with the \"Archived\" tab selected","stepMatchArguments":[{"group":{"start":29,"value":"\"/local-authority/referrals/archived\"","children":[{"start":30,"value":"/local-authority/referrals/archived","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"},{"group":{"start":76,"value":"\"Archived\"","children":[{"start":77,"value":"Archived","children":[{}]},{"children":[{}]}]},"parameterTypeName":"string"}]}]},
]; // bdd-data-end