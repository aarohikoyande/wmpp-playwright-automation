# WMPP Authentication and Navigation Discovery

## Authentication flow

The application does not redirect directly to Cognito when the application root is opened.

1. Navigate to `https://app.testing.wmpp.i2ncloud.com/auth/signin`.
2. The application renders the **West Midlands Placement Portal** sign-in page.
3. The page displays the verified button **Sign In**.
4. Selecting **Sign In** redirects to:
   `https://wmpp-testing.auth.eu-west-2.amazoncognito.com/login`.
5. Cognito receives `client_id`, `scope`, `response_type=code`, callback URL and state parameters.
6. The Cognito callback is:
   `https://app.testing.wmpp.i2ncloud.com/api/auth/callback/cognito`.

## Verified unauthenticated Cognito selectors

- Username: `#signInFormUsername`
- Password: `#signInFormPassword`
- Submit: Cognito submit control named **Sign in**
- Cognito page heading/text: `Sign in with your email and password`

No MFA entry or MFA automation is implemented.

## Role navigation mapping

Role navigation is blocked until an authorised test account is used and navigation is observed.

| Role | Navigation labels | Routes | Status |
| --- | --- | --- | --- |
| Local Authority (LA) | Not verified | Not verified | Blocked |
| Provider Admin | Not verified | Not verified | Blocked |
| Offer Manager | Not verified | Not verified | Blocked |
| QA | Not verified | Not verified | Blocked |

No role labels, routes or permissions have been invented.

## Missing prerequisites

- Approved authenticated account for each role.
- Approved MFA method and test-process approval.
- Approved read-only route list.
- Approved restricted-route list.
- Approved role-navigation labels.
- Approved session-expiry route and procedure.
- Automated profile-update approval, reset procedure and restoration details.

## Controlled execution readiness

The suite is ready for unauthenticated discovery and invalid-login coverage.

Authenticated tests remain blocked:

- `WMPP-SAFE-006`: session expiry.
- `WMPP-SAFE-007`: permitted read-only routes.
- `WMPP-SAFE-008`: restricted routes.
- `WMPP-SAFE-009`: Local Authority navigation.
- `WMPP-SAFE-010`: Provider Admin navigation.
- `WMPP-SAFE-011`: Offer Manager navigation.
- `WMPP-SAFE-012`: QA navigation.

The suite is trace-disabled and screenshot-disabled. It contains no provider, referral, category, service or document mutation.
