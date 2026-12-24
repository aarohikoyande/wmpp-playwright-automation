// Generated from: tests\features\wmpp-la-login.feature
import { test } from "../../../src/fixtures/testFixtures.js";

test.describe('WMPP Local Authority Login', () => {

  test('Verify LA dashboard', async ({ Given, When, Then, baseURL, loginPage, page, wmppPage }) => { 
    await Given('I open the WMPP login page', null, { loginPage }); 
    await When('I sign in with the configured LA credentials', null, { loginPage, wmppPage }); 
    await Then('I should see the LA dashboard', null, { baseURL, page }); 
  });

  test('Verify LA logout', async ({ Given, When, Then, And, baseURL, loginPage, page, wmppPage }) => { 
    await Given('I open the WMPP login page', null, { loginPage }); 
    await When('I sign in with the configured LA credentials', null, { loginPage, wmppPage }); 
    await And('I log out of WMPP', null, { wmppPage }); 
    await Then('I should return to the WMPP sign-in page', null, { baseURL, page, wmppPage }); 
  });

});

// == technical section ==

test.afterEach('AfterEach Hooks', ({ $runScenarioHooks, page }) => $runScenarioHooks('after', { page }));

test.use({
  $test: [({}, use) => use(test), { scope: 'test', box: true }],
  $uri: [({}, use) => use('tests\\features\\wmpp-la-login.feature'), { scope: 'test', box: true }],
  $bddFileData: [({}, use) => use(bddFileData), { scope: "test", box: true }],
});

const bddFileData = [ // bdd-data-start
  {"pwTestLine":6,"pickleLine":3,"tags":[],"steps":[{"pwStepLine":7,"gherkinStepLine":4,"keywordType":"Context","textWithKeyword":"Given I open the WMPP login page","stepMatchArguments":[]},{"pwStepLine":8,"gherkinStepLine":5,"keywordType":"Action","textWithKeyword":"When I sign in with the configured LA credentials","stepMatchArguments":[]},{"pwStepLine":9,"gherkinStepLine":6,"keywordType":"Outcome","textWithKeyword":"Then I should see the LA dashboard","stepMatchArguments":[]}]},
  {"pwTestLine":12,"pickleLine":8,"tags":[],"steps":[{"pwStepLine":13,"gherkinStepLine":9,"keywordType":"Context","textWithKeyword":"Given I open the WMPP login page","stepMatchArguments":[]},{"pwStepLine":14,"gherkinStepLine":10,"keywordType":"Action","textWithKeyword":"When I sign in with the configured LA credentials","stepMatchArguments":[]},{"pwStepLine":15,"gherkinStepLine":11,"keywordType":"Action","textWithKeyword":"And I log out of WMPP","stepMatchArguments":[]},{"pwStepLine":16,"gherkinStepLine":12,"keywordType":"Outcome","textWithKeyword":"Then I should return to the WMPP sign-in page","stepMatchArguments":[]}]},
]; // bdd-data-end