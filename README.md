# Playwright JavaScript Test Automation Framework

A JavaScript automation framework built with Playwright Test, the Page Object Model (POM), and axe-core. It runs functional, browser-validation, and accessibility tests in Chromium, Firefox, and WebKit, and produces Playwright HTML reports, structured JSON and JUnit results, screenshots, and traces.

## 1. Project overview

The project demonstrates a maintainable way to organize browser automation: test scenarios are separated from page interactions, common setup is provided through fixtures and helpers, and test runs can be inspected through Playwright's HTML report or the custom JSON report.

The current scenarios use public demo pages and local HTML fixtures. Adapt the test data, page objects, and assertions when targeting another application.

## 2. Project objectives

- Keep test scenarios readable and separate from UI interaction details.
- Run the same test suites using Chromium, Firefox, and WebKit.
- Exercise common login, navigation, form, and session behaviors.
- Run axe-core accessibility checks against selected WCAG tags.
- Retain useful test evidence and machine-readable execution results.
- Support local execution and GitHub Actions CI.

## 3. Key features

- Playwright Test projects configured for Chromium, Firefox, and WebKit.
- Page objects for shared page interactions.
- Custom fixtures for page objects and isolated browser contexts.
- Functional, browser-validation, and accessibility test suites.
- Configurable axe-core tags, scoped scans, and justified exclusions.
- Detailed accessibility attachments, including affected nodes and violation screenshots.
- Built-in Playwright HTML reporting and a custom JavaScript JSON reporter.
- Built-in Playwright JUnit XML reporting for optional Zephyr Scale Cloud imports.
- Failure screenshots, traces on the first retry, and run-scoped output folders.
- GitHub Actions workflow for cross-browser functional and accessibility tests.

## 4. Technology stack

| Technology | Use |
| --- | --- |
| Node.js (20 or newer) | Runtime; CI currently uses Node.js 22 |
| JavaScript (CommonJS) | Framework and test implementation |
| Playwright Test | Browser automation, projects, fixtures, and HTML reporting |
| `@axe-core/playwright` | axe-core accessibility analysis |
| npm | Dependency installation and project scripts |
| GitHub Actions | CI workflow and report/evidence artifacts |

Dependency versions are declared in [package.json](./package.json) and pinned by [package-lock.json](./package-lock.json). Application modules use CommonJS; the existing `.mjs` runner scripts remain ES modules.

## 5. Framework architecture

### Component responsibilities

- **Tests ([`tests/`](./tests/))** define functional, browser-validation, and accessibility scenarios and assertions.
- **Page objects ([`src/pages/`](./src/pages/))** wrap page-specific locators and actions. [`BasePage`](./src/pages/BasePage.js) contains shared browser interactions; [`HomePage`](./src/pages/HomePage.js) and [`LoginPage`](./src/pages/LoginPage.js) provide page-level behavior.
- **Fixtures ([`testFixtures.js`](./src/fixtures/testFixtures.js))** extend Playwright fixtures with page objects and an isolated browser context.
- **Utilities and helpers ([`src/helpers/`](./src/helpers/), [`src/utils/`](./src/utils/))** handle configuration, test data, screenshots, and accessibility scanning/report formatting. [`AxeHelper`](./src/helpers/AxeHelper.js) provides a small wrapper around the accessibility scan API.
- **Browser utility ([`BrowserManager.js`](./src/browser/BrowserManager.js))** offers direct browser and context lifecycle helpers; the main test suites use the Playwright projects from configuration.
- **Configuration ([`playwright.config.js`](./playwright.config.js), [`src/constants/`](./src/constants/))** defines browser projects, timeouts, retries, workers, output directories, and reporters.
- **Test data ([`test-data/`](./test-data/))** stores JSON data used by test scenarios.
- **Accessibility helper ([`AccessibilityHelper`](./src/utils/AccessibilityHelper.js))** runs axe-core, formats violations and nodes, and attaches JSON and screenshots to the Playwright test result.
- **Reporters** include Playwright's built-in HTML reporter and [`AdvancedJsonReporter`](./src/reporting/AdvancedJsonReporter.js), which serializes test, browser, attachment, and accessibility results.
- **Scripts ([`scripts/`](./scripts/))** start Playwright with a unique run ID and open the latest HTML report for a selected suite.

```mermaid
flowchart TD
    Commands["npm scripts"] --> Runner["scripts/run-tests.mjs"]
    Runner --> Config["playwright.config.js"]
    Config --> Projects["Playwright Test projects"]
    Projects --> Browsers["Chromium / Firefox / WebKit"]
    Projects --> Suites["Functional / accessibility / browser tests"]
    Suites --> Fixtures["Custom fixtures"]
    Fixtures --> Pages["Page objects"]
    Suites --> Helpers["Configuration, test data, and screenshot helpers"]
    Helpers --> Data["test-data/*.json"]
    Suites --> A11y["AccessibilityHelper"]
    A11y --> Axe["@axe-core/playwright"]
    A11y --> Attachments["Accessibility JSON and violation screenshots"]
    Projects --> HtmlReporter["Playwright HTML reporter"]
    Projects --> JsonReporter["AdvancedJsonReporter"]
    Projects --> JunitReporter["Playwright JUnit reporter"]
    HtmlReporter --> HtmlOutput["playwright-report/<suite>/<runId>/"]
    JsonReporter --> JsonOutput["reports/json/<suite>/<runId>-results.json"]
    JunitReporter --> JunitOutput["test-results/zephyr-results.xml"]
    Attachments --> Evidence["test-results/<suite>/<runId>/"]
```

## 6. Project folder structure

```text
.
├── .github/
│   └── workflows/
│       └── playwright-tests.yml
├── scripts/
│   ├── publish-zephyr-existing-execution.mjs
│   ├── publish-zephyr-results.mjs
│   ├── publish-wpb-t315-execution.mjs
│   ├── run-tests.mjs
│   ├── show-report.mjs
│   ├── zephyr-existing-execution-publisher.mjs
│   └── zephyr-junit.test.mjs
├── src/
│   ├── browser/
│   │   └── BrowserManager.js
│   ├── constants/
│   │   └── TestConstants.js
│   ├── fixtures/
│   │   └── testFixtures.js
│   ├── helpers/
│   │   ├── AxeHelper.js
│   │   ├── ConfigReader.js
│   │   ├── ScreenshotHelper.js
│   │   └── TestDataReader.js
│   ├── pages/
│   │   ├── BasePage.js
│   │   ├── HomePage.js
│   │   └── LoginPage.js
│   ├── reporting/
│   │   └── AdvancedJsonReporter.js
│   └── utils/
│       └── AccessibilityHelper.js
├── test-data/
│   ├── framework-sample.json
│   └── the-internet-auth.json
├── tests/
│   ├── accessibility/
│   │   ├── accessibility.spec.js
│   │   ├── home.spec.js
│   │   └── wcag.spec.js
│   ├── browser/
│   │   └── browser-validation.spec.js
│   └── functional/
│       ├── authentication.spec.js
│       ├── home.spec.js
│       ├── page-objects.spec.js
│       └── reusable-utilities.spec.js
├── .gitignore
├── package.json
├── package-lock.json
├── playwright.config.js
└── README.md
```

The following folders are generated by test runs and are ignored by Git: `test-results/`, `playwright-report/`, and `reports/`.

## 7. Prerequisites and installation

Prerequisites:

- Node.js 20 or newer and npm.
- Git is needed to clone the project or push it to GitHub.
- Playwright browser binaries for Chromium, Firefox, and WebKit.

From the project directory, install the locked npm dependencies and browser binaries:

```bash
npm ci
npx playwright install chromium firefox webkit
```

On GitHub Actions, the workflow uses `npx playwright install --with-deps chromium firefox webkit` to install browsers and Linux system dependencies.

## 8. Environment configuration

Playwright configuration loads variables from the root `.env` file using `dotenv` without overriding variables already set by the shell or CI. To load another local env file, set `DOTENV_CONFIG_PATH` to its path relative to the project root. Copy `.env.example` to `.env` and replace its placeholders locally. `.env` and the existing `scripts/data_test.env` are excluded from Git; never commit credential values.

| Variable | Purpose |
| --- | --- |
| `TEST_ENV` | Selects `development`, `staging`, `production`, or `wmpp`. Defaults to `development`. |
| `BASE_URL` | Generic Playwright `baseURL`; `ConfigReader` gives it precedence over the environment-specific variable. |
| `BASE_URL_DEVELOPMENT`, `BASE_URL_STAGING`, `BASE_URL_PRODUCTION`, `BASE_URL_WMPP` | Environment-specific base URLs used when `BASE_URL` is unset. Development defaults to the Playwright website, and WMPP defaults to its testing portal URL; staging and production require an explicit URL. |
| `AUTH_BASE_URL` | Optional generic URL for the authentication demo, separate from the framework's `BASE_URL`. |
| `AUTH_BASE_URL_DEVELOPMENT`, `AUTH_BASE_URL_STAGING`, `AUTH_BASE_URL_PRODUCTION` | Environment-specific authentication URL overrides. If unset, the auth test uses its URL from test data. |
| `TEST_USERNAME`, `TEST_PASSWORD` | Optional valid credentials for the authentication scenario. |
| `WMPP_LA_USERNAME`, `WMPP_LA_PASSWORD` | Independent Local Authority test-account credentials. |
| `WMPP_PROVIDER_ADMIN_USERNAME`, `WMPP_PROVIDER_ADMIN_PASSWORD` | Independent Provider Admin test-account credentials. |
| `WMPP_OFFER_MANAGER_USERNAME`, `WMPP_OFFER_MANAGER_PASSWORD` | Independent Offer Manager test-account credentials. |
| `WMPP_QA_USERNAME`, `WMPP_QA_PASSWORD` | Independent QA test-account credentials. |
| `TEST_LOGGED_IN_AS` | Optional expected text for the authenticated-user message. |
| `A11Y_TAGS` | Optional comma-separated axe-core tags. Defaults to `wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa`. |
| `PW_WORKERS` | Optional worker count or percentage. For example, `2` or `50%`. |
| `PW_RETRIES` | Optional non-negative global retry count. Defaults to 0 locally and 2 when `CI` is set. |
| `PW_RETRIES_CHROMIUM`, `PW_RETRIES_FIREFOX`, `PW_RETRIES_WEBKIT` | Optional per-project retry overrides. |
| `HEADLESS` | Set to `false` to disable headless mode; the headed npm script also passes Playwright's `--headed` option. |
| `PLAYWRIGHT_SLOW_MO` | Optional non-negative slow-motion delay in milliseconds. Defaults to 0. |
| `ZEPHYR_BASE_URL` | Optional Zephyr Scale Cloud API base URL. Defaults to `https://api.zephyrscale.smartbear.com/v2`. |
| `ZEPHYR_API_TOKEN` | Zephyr Scale API token; used only by explicit Zephyr commands. |
| `ZEPHYR_PROJECT_KEY` | Uppercase Jira project key for the import or existing-execution update. |
| `ZEPHYR_TEST_CYCLE_NAME` | Required name for the new test cycle created by the JUnit import. It does not select an existing cycle. |
| `ZEPHYR_TEST_CYCLE_KEY`, `ZEPHYR_TEST_CASE_KEY` | Explicit existing cycle and test-case keys for the update-existing publisher. |
| `ZEPHYR_DRY_RUN` | Defaults to `true` for the update-existing publisher. Only `false` enables its PUT request. |
| `ZEPHYR_JUNIT_REPORT_PATH` | Optional path to the JUnit report for update-existing publishing; defaults to `test-results/zephyr-results.xml`. |
| `ZEPHYR_PLAYWRIGHT_MAPPING_PATH` | Optional path to a project-specific Playwright/Zephyr mapping manifest. |
| `JIRA_BASE_URL` | Jira Cloud site URL, for example `https://your-domain.atlassian.net`. |
| `JIRA_EMAIL` | Jira account email used for API-token authentication. |
| `JIRA_API_TOKEN` | Jira Cloud API token; never printed or included in reports. |
| `JIRA_PROJECT_KEY` | Uppercase Jira project key for reported Playwright failures. |
| `JIRA_DRY_RUN` | Defaults to `true`; no Jira API requests are made in dry-run mode. |

For example, select a staging environment in PowerShell without putting a real host or credential in source control:

```powershell
$env:TEST_ENV = "staging"
$env:BASE_URL_STAGING = "https://your-staging-host"
$env:AUTH_BASE_URL_STAGING = "https://your-auth-host"
```

To select the WMPP testing portal locally, set `TEST_ENV=wmpp`. `BASE_URL_WMPP` can override its configured testing URL; the portal initiates the Cognito redirect, so use the portal URL rather than navigating directly to the Cognito domain.

The credential reader validates only the selected role's username/password environment variables and reports missing variable names without printing values. GitHub Actions passes all four role pairs from repository secrets to the functional and accessibility test steps. The workflow still runs the existing demo-oriented suites and does not offer WMPP as a test environment; add WMPP CI selection only alongside WMPP-specific tests and URL routing.

The current functional scenarios contain demo-site-specific locators and assertions. Pointing `BASE_URL` or `AUTH_BASE_URL` at a different application does not automatically adapt those tests; update the corresponding test data and page objects as needed.

## Zephyr Scale Cloud (manual publishing)

Playwright's built-in JUnit reporter writes `test-results/zephyr-results.xml` on each test run. This does not publish results. Publishing is a separate, explicit command and is never part of local test runs or GitHub Actions.

The publisher sends `projectKey` and `autoCreateTestCases=false` as query parameters to `https://api.zephyrscale.smartbear.com/v2/automations/executions/junit` (or the configured `ZEPHYR_BASE_URL`). It sends the XML in the multipart `file` field and a JSON `testCycle` multipart part containing the configured new cycle name. The endpoint uses the project key to create a cycle; `testCycle` customizes that new cycle and does not select an existing cycle by key. The publisher requires an API token, project key, new cycle name, and an unambiguous automated mapping for every testcase. It fails before making a request if any input or mapping is missing or invalid; it does not log the token or API response body. See SmartBear's [JUnit integration guide](https://support.smartbear.com/zephyr/docs/cloud/test-automation/junit-integration-and-similar/) and [JUnit endpoint reference](https://support.smartbear.com/zephyr-scale-cloud/api-docs/#operation/createJUnitExecutions).

### Configure confirmed test case mappings

The mapping source is the `Automation Mapping` worksheet in `test-data/wmpp/WMPP_LA_Test_Repository.xlsx`. Add a `Zephyr Test Case Key` column yourself and populate it with the existing Zephyr keys (for example, `PROJECT-T123`) only after confirming the corresponding test coverage. Keep the existing `Test Name` or semicolon-separated `Playwright Test ID` values aligned with the Playwright testcase title, and set `Automation Status` to `Automated` only for confirmed coverage. The publisher reads the workbook without changing it and prefixes each matching JUnit testcase name with its mapped key for Zephyr matching.

The workbook currently has no `Zephyr Test Case Key` column and its mappings are `Planned`; its `Test Case ID` values are internal labels, not confirmed Zephyr keys. Therefore there are currently no publishable mappings. Do not treat those internal IDs as Zephyr keys. The generated BDD scenario titles (such as `Verify LA dashboard`) are not mapped by default; add and verify their exact scenario mappings before including them in a publishing run. Unmapped or ambiguous tests are rejected, not uploaded.

### Offline WMPP mapping validation

The separate `test-data/wmpp/zephyr-playwright-mapping.json` manifest records the confirmed WPB Zephyr keys, unique proposed internal scenario IDs, and current Playwright coverage. Partial entries are candidate references only; only fully covered scenarios can have an `executionMapping`. Reusing one Playwright test for multiple Zephyr keys requires an explicit shared-coverage group and rationale.

Run `npm run validate:zephyr-mapping` to validate the manifest against the workbook, the approved `WPB-T315` through `WPB-T333` key list, the referenced spec titles, and `ZEPHYR_DRY_RUN=true`. The command makes no network/API calls and writes `reports/zephyr/mapping-validation.json` locally. It does not modify tests, the workbook, `.env`, or the Zephyr publisher. The manifest contains one `FULL` execution mapping (`WPB-T315`); the remaining cases are partial or not automated.

Run `npm run test:zephyr-mapping` for focused offline checks of the validator. Neither command executes Playwright tests or publishes results.

### Read-only cycle inspection

Run `npm run zephyr:cycle -- --cycle=WPB-R123` to inspect an existing Zephyr cycle. The command accepts either a numeric cycle ID or a cycle key belonging to `ZEPHYR_PROJECT_KEY`. It validates the cycle with `GET /testcycles/{testCycleIdOrKey}`, then retrieves its execution records with the documented `GET /testexecutions` filters and `maxResults`/`startAt` pagination. It writes a JSON report under `reports/zephyr/`.

The report deduplicates the execution-backed test-case keys and classifies them using `test-data/wmpp/zephyr-playwright-mapping.json` as `FULL`, `PARTIAL`, `NOT AUTOMATED`, or `UNMAPPED`. It also records duplicate execution keys and pagination completeness. This is inspection only: it does not run Playwright or make Zephyr write requests. `ZEPHYR_DRY_RUN=true` is required.

Zephyr's execution-list endpoint only returns cases with execution records. It cannot enumerate cycle members that have never been executed; consequently, the report marks full cycle membership as unknown, including when there are no execution records. It does not interpret a zero-record response as proof that the cycle has no test cases.

Run `npm run test:zephyr-cycle` for mocked offline coverage of pagination, duplicate keys, missing mappings, API failures, and empty execution results.

### Update an existing Zephyr execution

The reusable update-existing publisher targets only the explicitly selected project, cycle, and case. The selected case must have exactly one `FULL` entry in the mapping manifest, and the fresh JUnit report must contain exactly one matching result. The publisher verifies the cycle, project, and the single existing execution before sending `PUT /testexecutions/{id}`; it never creates an execution and never falls back to `POST`. It then reads the same execution back and verifies the identifiers and status.

The built-in mapping manifest currently covers project `WPB`; it has a `FULL` mapping only for `WPB-T315`. To use another project or case, provide a matching manifest with verified `FULL` mappings by setting `ZEPHYR_PLAYWRIGHT_MAPPING_PATH`. Missing, partial, ambiguous, or unmapped cases are rejected.

Dry-run is the default and performs no Zephyr API requests:

```powershell
$env:ZEPHYR_PROJECT_KEY = "WPB"
$env:ZEPHYR_TEST_CYCLE_KEY = "WPB-R61"
$env:ZEPHYR_TEST_CASE_KEY = "WPB-T315"
$env:ZEPHYR_DRY_RUN = "true"
npm run publish:zephyr:update-existing
```

Run Playwright immediately before publishing so `test-results/zephyr-results.xml` is fresh. JUnit timestamps and file modification time must both be within 60 minutes.

**Warning: live publishing updates the one existing Zephyr execution in the selected cycle; it does not create a new execution.** Only after confirming the dry-run report and target, opt in explicitly:

```powershell
$env:ZEPHYR_API_TOKEN = "<your token>"
$env:ZEPHYR_DRY_RUN = "false"
npm run publish:zephyr:update-existing
```

The report is written under `reports/zephyr/` and includes the target, mapping, JUnit result, existing execution identifiers, update HTTP status, and read-back verification. Tokens and authorization headers are not included.

### WPB-T315 compatibility command

`npm run publish:zephyr:wpb-t315` remains as a compatibility wrapper pinned to `WPB` / `WPB-R61` / `WPB-T315`. If configured target environment variables disagree with those values, the command stops. It uses the same mapping, freshness, dry-run, existing-execution-only PUT, verification, and reporting safeguards as the reusable command.

Dry-run remains the default. Set `ZEPHYR_DRY_RUN=false` only for an explicitly authorized update. This flow publishes the testcase-level status only, not individual Zephyr test-step results.

### Set credentials and publish

Copy the variable names from `.env.example` to the ignored local `.env`, or set them in a secret manager/CI environment. Create an API token in Zephyr Scale Cloud and store it only in `ZEPHYR_API_TOKEN`. `ZEPHYR_TEST_CYCLE_NAME` is for the separate JUnit importer, which creates a new cycle. To update an existing cycle, use the update-existing command and explicitly select `ZEPHYR_PROJECT_KEY`, `ZEPHYR_TEST_CYCLE_KEY`, and `ZEPHYR_TEST_CASE_KEY`. The JUnit importer does not accept an existing cycle key. `ZEPHYR_BASE_URL` is optional and should be the API base URL ending in `/v2` when using a non-US region.

Supported regional API base URLs are `https://api.zephyrscale.smartbear.com/v2` (US, default), `https://eu.api.zephyrscale.smartbear.com/v2` (EU), `https://au.api.zephyrscale.smartbear.com/v2` (AU), and `https://de.api.zephyrscale.smartbear.com/v2` (DE).

Run tests to generate the report, for example:

```powershell
npx playwright test --project=chromium
```

For a local, network-independent report-generation check:

```powershell
npx playwright test tests/functional/reusable-utilities.spec.js --project=chromium --grep "initializes page objects and reads reusable framework settings and data"
```

After confirming every test in the report is mapped and that a new cycle with the configured name should be created, publish explicitly:

```powershell
npm run publish:zephyr
```

The publisher does not create test cases (`autoCreateTestCases=false`), but the JUnit endpoint creates a new test cycle for the import; `ZEPHYR_TEST_CYCLE_NAME` customizes its name. It cannot target an existing cycle by key. It will reject the current workbook until its mappings have been confirmed and updated manually. A successful local XML generation or a configured publisher is not evidence that a Zephyr import has succeeded; confirm the result in Zephyr after an authorized import.

## Jira Cloud failure reporting

The separate Jira reporter is registered alongside the existing HTML, Advanced JSON, JUnit, and list reporters. It captures final unexpected test failures, including the test title, browser, effective `TEST_ENV`, error message, stack trace, and a screenshot path when Playwright attached one. It writes the captured data to `reports/jira/<runId>-failures.json`; screenshot files are referenced by path and are not uploaded.

Jira reporting starts in dry-run mode. `JIRA_DRY_RUN` defaults to `true`, and in this mode the reporter writes local failure details but makes no Jira requests and creates no issues. Keep it `true` until issue creation has been separately approved. Setting `JIRA_DRY_RUN=false` enables the Jira Cloud REST API flow: it searches the configured project for the generated automation label, skips an existing match, and otherwise creates a Bug issue. The stable label is a SHA-256-derived identifier based on the test source path and title path, so the same test across browser projects uses the same duplicate key. Renaming or moving a test changes that identifier.

The live API flow uses Jira REST API v3 with Basic authentication from `JIRA_EMAIL` and `JIRA_API_TOKEN`. Credentials and API response bodies are not printed. The project key, site URL, and credentials are only required when dry-run is disabled. Jira issue creation is independent of Zephyr publishing; neither the Jira reporter nor its tests invoke the Zephyr publisher.

Add these variable names to the ignored local `.env` only when configuring Jira. The checked-in `.env.example` contains empty placeholders and keeps `JIRA_DRY_RUN=true`. Focused Jira tests use mocked API responses and make no real Jira requests:

```powershell
npm run test:jira-reporter
```

The Jira reporter does not replace or reconfigure the existing HTML, Advanced JSON, Excel execution, JUnit, or list reporting paths.

### Read-only Jira connection check

The explicit connection check loads `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, and `JIRA_PROJECT_KEY` from the local `.env` (or `DOTENV_CONFIG_PATH`) and sends one read-only `GET /rest/api/3/project/{JIRA_PROJECT_KEY}` request. It prints only authentication status, project accessibility, HTTP status, and a sanitised error when needed. It never prints credentials or response bodies and has no issue mutation or attachment upload operations. `JIRA_DRY_RUN` is left unchanged.

Run the check only after approving a live read-only Jira request:

```powershell
npm run check:jira-connection
```

Its mocked tests cover successful access, rejected credentials, and insufficient project permissions without making network requests:

```powershell
npm run test:jira-connection
```

## 9. Functional tests

The functional suite is in `tests/functional/`. It covers demo authentication outcomes, the Playwright home page, POM interactions, and reusable framework utilities.

```bash
npm run test:functional
```

The suite runs against all configured browser projects unless a browser project is explicitly selected.

### Command reference

The following table covers the npm scripts currently declared in `package.json`.

| Command | Purpose | Expected result |
| --- | --- | --- |
| `npm test` | Run all discovered test suites. | Playwright runs tests in all configured browser projects and writes reports/evidence. |
| `npm run test:headed` | Run all suites with headed browsers. | Playwright launches visible browser windows and writes reports/evidence. |
| `npm run test:chrome` | Run all suites on the Chromium project. | Results and reports for the Chromium project. |
| `npm run test:firefox` | Run all suites on the Firefox project. | Results and reports for the Firefox project. |
| `npm run test:webkit` | Run all suites on the WebKit project. | Results and reports for the WebKit project. |
| `npm run test:all-browsers` | Run all suites on all configured browser projects. | Cross-browser results and reports. |
| `npm run test:browser` | Run only `tests/browser/`. | Browser-validation results and reports. |
| `npm run test:functional` | Run `tests/functional/`. | Functional results and reports for all configured browser projects. |
| `npm run test:accessibility` | Run `tests/accessibility/`. | Accessibility results and reports for all configured browser projects. |
| `npm run test:zephyr-junit` | Test the read-only Zephyr JUnit mapping logic. | Focused mapping validation; makes no API requests. |
| `npm run test:zephyr-existing-execution` | Test update-existing safety and compatibility behavior. | Uses mocked API responses; no Zephyr requests. |
| `npm run test:jira-reporter` | Test Jira reporting and duplicate detection with mocked API responses. | No real Jira requests or issues are created. |
| `npm run publish:zephyr` | Manually publish the existing JUnit report. | Imports only after credentials, cycle, and every automated mapping pass validation. |
| `npm run publish:zephyr:update-existing` | Update the selected existing Zephyr execution. | Dry-run by default; live mode only with `ZEPHYR_DRY_RUN=false`. |
| `npm run publish:zephyr:wpb-t315` | Run the WPB-R61/WPB-T315 compatibility wrapper. | Pinned target; dry-run by default and updates only the existing execution. |
| `npm run test:wmpp-la-bdd` | Generate and run the WMPP LA BDD smoke scenario in Chromium. | Functional reports for the selected BDD scenario. |
| `npm run test:wmpp-la-bdd-valid` | Generate and run the WMPP LA valid-login scenario in Chromium. | Functional reports for the selected BDD scenario, provided its prerequisites are configured. |
| `npm run report` | Open the latest `all` HTML report. | Starts Playwright's HTML report viewer for the most recently completed `all` run. |
| `npm run report:functional` | Open the latest functional HTML report. | Starts the viewer for the most recently completed functional run. |
| `npm run report:accessibility` | Open the latest accessibility HTML report. | Starts the viewer for the most recently completed accessibility run. |

### WMPP BDD scenarios

Gherkin features belong in `tests/features/wmpp/`, with JavaScript step definitions in `tests/steps/wmpp/`. The recursive BDD configuration discovers additional feature and step files in those folders. For future Local Authority or Provider Admin coverage, add scenarios to a role-appropriate feature file and implement their steps in a matching `.steps.js` file, reusing the existing `loginPage` fixture and role-specific page objects. Generated Playwright specs are written to `tests/functional/bdd-generated/` and are not source files. The LA valid-login scenario reads `WMPP_LA_USERNAME` and `WMPP_LA_PASSWORD` from the ignored `.env` and verifies the authorised LA account reaches `/local-authority/referrals/active` on the configured WMPP origin. MFA is disabled for this account; if an unexpected MFA challenge appears, the test stops without entering or bypassing MFA codes. BDD auth projects disable screenshots and traces, and scenario teardown clears form values and removes URL query/hash data before Playwright captures failure context.

## 10. Accessibility tests

The accessibility suite is in `tests/accessibility/`. It includes compliant local HTML fixtures, controlled pages with known violations, scoped scans, configurable WCAG tags, and justified exclusions.

`AccessibilityHelper` uses `@axe-core/playwright` and applies the configured tags with axe's `withTags`. The default tags are WCAG 2.0 A/AA, WCAG 2.1 A/AA, and WCAG 2.2 AA. A test can override tags, limit a scan to a page section, or exclude a selector with a required justification.

For each detected violation, the formatted report includes the axe rule ID, impact, WCAG tags and mapped criteria, description, help text and URL, affected HTML snippets, CSS selectors, failure summaries, and remediation hints derived from axe's failure summaries. The full axe results and scan metadata are also retained in the accessibility attachment.

axe impact is categorized as Critical, Serious, Moderate, or Minor; an individual finding with no assigned impact is retained as `Not assigned`. The impact summary counts each violation rule once per scan at its reported impact. `affectedNodeCount` is calculated separately by summing the affected nodes for those violations; it is not the number of unique rule IDs, and the same DOM element can be counted under more than one rule. The custom JSON report also includes unique rule IDs and summaries by WCAG criterion and browser. A violation mapped to multiple criteria contributes to each corresponding criterion group.

```bash
npm run test:accessibility
```

Automated axe checks cover many detectable rules on the rendered page, but cannot establish full WCAG conformance. Manual keyboard-only checks and testing with representative screen readers are still necessary.

## 11. Run tests on individual browsers

These scripts run the complete test set on the named Playwright project:

```bash
npm run test:chrome
npm run test:firefox
npm run test:webkit
```

The npm script `test:chrome` selects Playwright's `chromium` project.

## 12. Run all browser tests

Run all discovered test suites across Chromium, Firefox, and WebKit with either command:

```bash
npm run test:all-browsers
npm test
```

`npm run test:browser` runs only the browser-validation tests in `tests/browser/`; it is not a substitute for the functional and accessibility suites.

## 13. Run in headed mode

```bash
npm run test:headed
```

This runs all suites with Playwright's headed option. Use a graphical desktop session capable of displaying browser windows.

## 14. HTML reports

The Playwright HTML reporter is configured in `playwright.config.js` and is the interactive report for exploring test outcomes, errors, and attached evidence. The report output is run-scoped:

```text
playwright-report/<suite>/<runId>/index.html
```

For example, a functional report is under `playwright-report/functional/<runId>/index.html`.

Use the existing npm scripts to open the latest report for a suite:

```bash
npm run report
npm run report:functional
npm run report:accessibility
```

`npm run report` opens the latest `all` report. The suite-specific commands open the latest completed report in their corresponding folders. A report must exist before its viewer command can succeed.

## 15. Custom JSON reporting

`AdvancedJsonReporter` writes one machine-readable JSON file per test run:

```text
reports/json/<suite>/<runId>-results.json
```

The report includes run status and timing, total and per-browser test summaries, test names and descriptions, statuses (including flaky tests), errors and stacks, attempts, attachment references, and accessibility scan details. Each browser summary includes pass/fail/skip counts, cumulative test duration, and `errorDetails` with the failing test and serialized error. Accessibility summaries are grouped by browser and include scan counts, violation and affected-node totals, unique rule IDs, and impact counts; individual scan entries retain axe results, affected HTML, selectors, WCAG criteria, and impact details for comparison.

The runner creates a unique run ID for each invocation, and the reporter writes to a temporary file before renaming it to the completed JSON file. This avoids separate test runs overwriting one another. Keep the referenced `test-results/` evidence alongside the JSON file when consuming attachment paths.

## 16. Screenshots and traces

Playwright is configured to capture a screenshot on test failure and a trace on the first retry:

- Failure screenshots and test artifacts are stored below `test-results/<suite>/<runId>/`.
- Trace archives are attached to the relevant test result when a retry occurs.
- `ScreenshotHelper` saves explicitly requested screenshots in a test's `screenshots/` subfolder and uses sanitized, timestamped filenames.
- Accessibility scans with violations attach a named violation screenshot and a JSON report to the test, even when the test passes by asserting the known violations.

Traces are configured for retries, not every first-attempt failure. On a local run with the default retry count of 0, a failing test will have a failure screenshot but may not have a trace. Set `PW_RETRIES` above 0 to collect traces after a first failure.

## 17. GitHub Actions CI/CD

The workflow is [`.github/workflows/playwright-tests.yml`](./.github/workflows/playwright-tests.yml). It runs on Ubuntu with Node.js 22 and a 45-minute job timeout. Its steps:

1. Check out the repository and configure npm caching.
2. Install dependencies with `npm ci`.
3. Install Chromium, Firefox, WebKit, and their system dependencies.
4. Run `npm run test:functional` and `npm run test:accessibility` using the configured browser projects.
5. Upload the HTML reports, JSON reports, JUnit XML, and `test-results` evidence even if earlier test steps fail. The workflow never publishes to Zephyr.

The workflow sets `CI=true` and `PW_WORKERS=2`. It does not suppress test failures. Uploaded artifacts are named with the GitHub run ID and retained for 14 days.

## 18. Workflow triggers and artifact downloads

The workflow runs automatically for pushes and pull requests. To start it manually:

1. Open the repository on GitHub and select **Actions**.
2. Select **Playwright CI**.
3. Select **Run workflow**, choose the test environment, and start the run.
4. Open the completed workflow run and download the `playwright-reports-<run-id>` artifact from the **Artifacts** section.

The artifact contains the functional and accessibility HTML reports, their custom JSON results, and their test evidence. Download and extract it to inspect the HTML report locally.

## 19. Configure environments and GitHub Secrets

The manual workflow input supports `development`, `staging`, and `production`. For push and pull-request runs, the workflow uses the GitHub Actions variable `TEST_ENV` if set, otherwise it selects `development`.

Configure GitHub Actions **repository or organization variables** for the relevant `BASE_URL_<ENV>` and, if needed, `AUTH_BASE_URL_<ENV>` values. The workflow prefers the URL for the selected environment and falls back to the generic `BASE_URL` or `AUTH_BASE_URL` variable. `TEST_LOGGED_IN_AS` can also be supplied as a variable.

Configure these values as GitHub Actions **secrets**, not variables, when private test credentials are needed:

- `TEST_USERNAME`
- `TEST_PASSWORD`
- `WMPP_LA_USERNAME` and `WMPP_LA_PASSWORD`
- `WMPP_PROVIDER_ADMIN_USERNAME` and `WMPP_PROVIDER_ADMIN_PASSWORD`
- `WMPP_OFFER_MANAGER_USERNAME` and `WMPP_OFFER_MANAGER_PASSWORD`
- `WMPP_QA_USERNAME` and `WMPP_QA_PASSWORD`

Do not commit passwords, tokens, or real credentials. The WMPP variables are available to the workflow's test steps as environment variables, but no WMPP authentication test currently consumes them. The authentication fixture has existing test-data defaults for its demo scenario; replace or override them appropriately for private test environments. The workflow uses repository/organization variables and secrets; it does not declare a protected GitHub deployment environment.

## 20. Troubleshooting

| Symptom | Checks |
| --- | --- |
| Browser executable is missing | Run `npx playwright install chromium firefox webkit`. On Linux CI, install with `--with-deps` as the workflow does. |
| `TEST_ENV` is rejected | Use exactly `development`, `staging`, `production`, or `wmpp`. |
| No base URL is configured | Set `BASE_URL` or the matching `BASE_URL_<ENV>`. Non-development environments do not have a default URL. |
| Login tests navigate to the wrong host | Check `AUTH_BASE_URL` and `AUTH_BASE_URL_<ENV>`; authentication uses a URL separate from the framework `BASE_URL`. |
| Credentials are rejected | Verify the test account and GitHub secret names. Do not put credentials in the test source or logs. |
| No HTML report can be opened | Run the corresponding suite first, then use its `npm run report...` command. |
| Accessibility report has no violations | This can be expected for a compliant fixture. The accessibility suite also includes controlled fixtures with known violations. |
| A trace is missing after a failure | Traces are recorded on retry. Enable at least one retry with `PW_RETRIES` or run in CI, where retries default to 2. |
| A command appears to overwrite another result | Check that the run was started through an npm test script, which assigns a unique run ID. Avoid reusing `PLAYWRIGHT_REPORT_RUN_ID` manually. |

## 21. Known limitations

- The included test scenarios are examples tied to public demo sites and local fixtures, not a generic test suite for any application.
- Changing a base URL does not update selectors, expected text, or authentication behavior; those must match the target application.
- Automated accessibility scans cannot validate every WCAG requirement or replace manual assistive-technology testing.
- Trace collection is retry-based and therefore is not guaranteed for every failed first attempt.
- GitHub Actions artifacts are generated only when the workflow runs in a GitHub repository with Actions enabled.

## 22. Future enhancements

Possible follow-up work, depending on project needs:

- Add application-specific page objects and test data for the target system.
- Add documented keyboard and screen-reader test procedures.
- Introduce a browser or environment matrix if independent CI jobs are useful.
- Add retention and trend analysis for historical JSON reports.
- Add schema validation for the custom JSON report if downstream consumers require a stable contract.
