Feature: WMPP Local Authority accessibility

  Scenario: WMPP application sign-in page meets the configured WCAG criteria
    Given I open the WMPP application sign-in page
    When I scan the WMPP page using the configured WCAG criteria
    Then the accessibility report should contain no violations
    And the report should list the configured WCAG criteria

  Scenario: Authenticated LA Referral Listing page meets the configured WCAG criteria
    Given I open the WMPP login page
    When I sign in with the configured LA credentials
    And I navigate to the Active referrals page
    Then I should see the Referrals heading
    And I should see the Saved, Active and Archived referral tabs
    When I scan the WMPP page using the configured WCAG criteria
    Then the accessibility report should contain no violations
    And the report should list the configured WCAG criteria
