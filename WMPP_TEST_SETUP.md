# WMPP Test Setup

## 1. Environment

- Environment: WMPP Testing / Non-production
- Application: West Midlands Placement Portal
- Base URL: https://app.testing.wmpp.i2ncloud.com
- Cognito domain: https://wmpp-testing.auth.eu-west-2.amazoncognito.com

## 2. Specification Documents

- Provider profile specification path: TBD
- SIC validation specification path: TBD
- Role permissions document: [LA and Provider Roles and Permissions](https://necsws.sharepoint.com/:x:/r/sites/JE-Justice-MediaManager/_layouts/15/Doc.aspx?sourcedoc=%7BC8F04A9B-9F61-41A8-9B95-E589C478058B%7D&file=LA%20%26%20Prov%20Roles%20%26%20Permissions.xlsx&action=default&mobileredirect=true)
- Role permissions document path: SharePoint link above
- Category and framework rules path: TBD
- Additional requirements / Confluence reference: TBD

## 3. Authentication and Test Roles

- Authentication provider: AWS Cognito
- Available test roles:
  - Local Authority (LA)
  - Provider Admin
  - Offer Manager
  - QA
- Approved MFA method: Not applicable; the authorised LA test account uses username and password only
- MFA disabled for the authorised LA test account: Yes
- Authentication test account role: Local Authority (LA)
- LA landing page: https://app.testing.wmpp.i2ncloud.com/local-authority/referrals/active

## 4. Dedicated Non-Production Test Record

- Test provider name: Testing Provider Sixteen
- Test provider ID: `1e4b1ccd-f71a-41c5-9dd1-1be8cae71e03`
- Test service type: SA and Resi
- Environment where record exists: WMPP Testing
- Approved for automated profile updates: TBD
- Record owner / responsible team: TBD
- Approved test account role: Provider Admin and Offer Manager

## 5. Reset / Restore Policy

- Approved reset procedure: TBD
- Who can authorise restoration: TBD
- Who can perform restoration: TBD
- Original test data backup location: TBD
- Restoration frequency: TBD
- How to verify restoration: TBD
- Approval/reference ticket: TBD

## 6. Restrictions

- Production data must not be used.
- Credentials, passwords, MFA codes and tokens must not be stored here.
- Shared test records must not be modified without approval.
- Profile changes must follow the approved reset/restore policy.
- Tests must not proceed with destructive updates if approval or restoration details are missing.
