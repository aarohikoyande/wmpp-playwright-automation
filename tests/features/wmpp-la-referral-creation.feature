@wmpp @local_authority @referral_creation @zephyr_WPB_T379
Feature: Create a referral as a Local Authority user

  As a Local Authority user
  I want to create a placement referral
  So that the referral can be sent to providers successfully

  Background:
    Given I open the WMPP login page
    And I sign in with the configured LA credentials

  @smoke @regression
  Scenario: Successfully create a referral
    # Placement Details page
    When I click on New Referral
    Then the Placement details page should be displayed

    When I select placement type "Supported Accommodation"
    Then placement type "Supported Accommodation" should be selected

    When I enter the required start date "12/12/2027"
    Then the required start date should be displayed as "12/12/2027"

    When I enter the response required by date "12/12/2027"
    Then the response required by date should be displayed as "12/12/2027"

    When I select "No" for "Is this a sibling placement?"
    Then the sibling placement option "No" should be selected

    When I select "No" for "Is this a parent and child placement?"
    Then the parent and child placement option "No" should be selected

    When I select "No" for "Is there a preferred location for the placement?"
    Then the preferred location option "No" should be selected

    When I select "No" for "Are there any locations the placement cannot be?"
    Then the locations the placement cannot be option "No" should be selected

    When I click Continue
    Then the Child's Details page should be displayed

    # Child's Details page
    When I enter the child's initials "AAK"
    Then the child's initials should be displayed as "AAK"

    When I enter the child's ID or reference number "0001"
    Then the child's ID or reference number should be displayed as "0001"

    When I enter the child's age "6"
    Then the child's age should be displayed as "6"

    When I select gender "Male"
    Then gender "Male" should be selected

    When I select ethnicity "White - British"
    Then ethnicity "White - British" should be selected

    When I select preferred language "English"
    Then preferred language "English" should be selected

    When I select religion "Hindu"
    Then religion "Hindu" should be selected

    When I select "No" for placement restrictions
    Then the placement restrictions option "No" should be selected

    When I click Continue
    Then the Child's support needs page should be displayed

    # Child's Support Needs page
    When I select the following internal reporting support needs:
      | Support need          |
      | County lines          |
      | Anti-social behaviour |
    Then the following support needs should be selected:
      | Support need          |
      | County lines          |
      | Anti-social behaviour |

    When I click Continue
    Then the Important referral information page should be displayed

    # Important Referral Information page
    When I enter "ABC" in the Important referral information field
    Then the Important referral information field should contain "ABC"

    When I click Continue
    Then the Upload documents page should be displayed

    # Upload Documents page
    When I upload the approved synthetic referral document
    Then the document should be uploaded successfully

    When I click Continue
    Then the uploaded documents should be displayed in the document list

    When I click Continue
    Then the Select Categories page should be displayed

    # Zephyr says select at least one category, while its expected result lists all four.
    # Confirm the intended selection before implementing this step.
    When I select the approved referral categories
    Then the selected referral categories should be displayed

    When I click Continue
    Then the Exclude Providers page should be displayed

    # Exclude Providers page
    When I leave all providers unselected for exclusion
    Then no providers should be selected for exclusion

    # Final submission - creates a referral business record.
    When I click Send referral
    Then the referral should be created successfully
    And a referral reference should be generated
