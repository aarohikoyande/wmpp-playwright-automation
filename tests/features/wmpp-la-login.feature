Feature: WMPP Local Authority Login

  Scenario: Verify LA dashboard
    Given I open the WMPP login page
    When I sign in with the configured LA credentials
    Then I should see the LA dashboard

  Scenario: Verify LA logout
    Given I open the WMPP login page
    When I sign in with the configured LA credentials
    And I log out of WMPP
    Then I should return to the WMPP sign-in page
