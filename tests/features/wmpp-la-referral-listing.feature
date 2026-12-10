Feature: WMPP Local Authority referral listing navigation

  @zephyr_WPB_T315
  Scenario: Select the Active referrals tab
    Given I open the WMPP login page
    When I sign in with the configured LA credentials
    And I navigate to the Active referrals page
    Then I should see the Referrals heading
    And I should see the Saved, Active and Archived referral tabs
    When I select the "Active" referral tab
    Then the referral route should be "/local-authority/referrals/active" with the "Active" tab selected

  Scenario: Select the Saved referrals tab
    Given I open the WMPP login page
    When I sign in with the configured LA credentials
    And I navigate to the Active referrals page
    Then I should see the Referrals heading
    And I should see the Saved, Active and Archived referral tabs
    When I select the "Saved" referral tab
    Then the referral route should be "/local-authority/referrals/saved" with the "Saved" tab selected

  Scenario: Select the Archived referrals tab
    Given I open the WMPP login page
    When I sign in with the configured LA credentials
    And I navigate to the Active referrals page
    Then I should see the Referrals heading
    And I should see the Saved, Active and Archived referral tabs
    When I select the "Archived" referral tab
    Then the referral route should be "/local-authority/referrals/archived" with the "Archived" tab selected
