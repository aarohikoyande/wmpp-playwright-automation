"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const test_1 = require("@playwright/test");
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const dotenv_1 = require("dotenv");
const { defineBddConfig } = require("playwright-bdd");
const configuredEnvFile = process.env.DOTENV_CONFIG_PATH?.trim();
dotenv_1.config({
    path: configuredEnvFile
        ? (0, node_path_1.resolve)(__dirname, configuredEnvFile)
        : (0, node_path_1.join)(__dirname, ".env"),
});
const bddTestDir = defineBddConfig({
    features: "./tests/features/**/*.feature",
    steps: [
        "./tests/steps/**/*.js",
        "./src/fixtures/testFixtures.js",
    ],
    outputDir: "./tests/functional/bdd-generated",
    featuresRoot: "./tests/features",
});
const TestConstants_1 = require("./src/constants/TestConstants");
const ConfigReader_1 = require("./src/helpers/ConfigReader");
const isHeadless = process.env.HEADLESS !== "false";
const normalizedArguments = process.argv.map((argument) => argument.replace(/\\/g, "/").toLowerCase());
const inferredReportSuite = normalizedArguments.some((argument) => argument.includes("tests/accessibility"))
    ? "accessibility"
    : normalizedArguments.some((argument) => argument.includes("tests/functional"))
        ? "functional"
        : normalizedArguments.some((argument) => argument.includes("tests/browser"))
            ? "browser"
            : "all";
const configuredReportSuite = process.env.PLAYWRIGHT_REPORT_SUITE;
const reportSuites = [
    "all",
    "accessibility",
    "browser",
    "chromium",
    "firefox",
    "functional",
    "webkit",
];
function isReportSuite(value) {
    return reportSuites.some((suite) => suite === value);
}
if (configuredReportSuite &&
    !isReportSuite(configuredReportSuite)) {
    throw new Error(`Unsupported PLAYWRIGHT_REPORT_SUITE: ${configuredReportSuite}`);
}
const reportSuite = configuredReportSuite && isReportSuite(configuredReportSuite)
    ? configuredReportSuite
    : inferredReportSuite;
const runId = process.env.PLAYWRIGHT_REPORT_RUN_ID ??
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${process.pid}-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`;
const defaultRetries = readNonNegativeInteger(process.env.PW_RETRIES, "PW_RETRIES") ?? (process.env.CI ? 2 : 0);
const configuredWorkers = readWorkers(process.env.PW_WORKERS);
const slowMo = Number(process.env.PLAYWRIGHT_SLOW_MO ?? 0);
if (!Number.isFinite(slowMo) || slowMo < 0) {
    throw new Error("PLAYWRIGHT_SLOW_MO must be a non-negative number.");
}
function readNonNegativeInteger(value, variableName) {
    if (value === undefined || value.trim() === "") {
        return undefined;
    }
    const parsedValue = Number(value);
    if (!Number.isInteger(parsedValue) || parsedValue < 0) {
        throw new Error(`${variableName} must be a non-negative integer.`);
    }
    return parsedValue;
}
function readWorkers(value) {
    if (value === undefined || value.trim() === "") {
        return process.env.CI ? 1 : undefined;
    }
    const workerValue = value.trim();
    const count = Number(workerValue);
    if (Number.isInteger(count) && count > 0) {
        return count;
    }
    const percentage = /^(\d{1,3})%$/.exec(workerValue);
    if (percentage) {
        const percentValue = Number(percentage[1]);
        if (percentValue > 0 && percentValue <= 100) {
            return workerValue;
        }
    }
    throw new Error("PW_WORKERS must be a positive integer or a percentage from 1% to 100%.");
}
function projectRetries(browser) {
    return readNonNegativeInteger(process.env[`PW_RETRIES_${browser.toUpperCase()}`], `PW_RETRIES_${browser.toUpperCase()}`);
}
const browserProjectDefinitions = [
    { name: "chromium", device: "Desktop Chrome" },
    { name: "firefox", device: "Desktop Firefox" },
    { name: "webkit", device: "Desktop Safari" },
];
const cycleBrowsers = process.env.ZEPHYR_CYCLE_BROWSERS
    ? process.env.ZEPHYR_CYCLE_BROWSERS.split(",")
    : [];
if (cycleBrowsers.some((browser) => !browserProjectDefinitions.some((project) => project.name === browser))) {
    throw new Error("ZEPHYR_CYCLE_BROWSERS contains an unsupported browser.");
}
const cycleRunId = process.env.ZEPHYR_CYCLE_RUN_ID;
if (cycleRunId && !/^[A-Za-z0-9_-]+$/.test(cycleRunId)) {
    throw new Error("ZEPHYR_CYCLE_RUN_ID contains unsupported characters.");
}
const unitTestIgnore = "**/unit/**";
const browserProjects = browserProjectDefinitions.map(({ name, device }) => {
    const retries = projectRetries(name);
    return {
        name,
        ...(retries === undefined ? {} : { retries }),
        testIgnore: ["**/*.feature.spec.js", unitTestIgnore],
        use: {
            ...test_1.devices[device],
            launchOptions: {
                slowMo,
                ...(name === "chromium" ? { args: ["--disable-dev-shm-usage"] } : {}),
            },
        },
    };
});
module.exports = (0, test_1.defineConfig)({
    testDir: "./tests",
    testIgnore: unitTestIgnore,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: defaultRetries,
    workers: configuredWorkers,
    outputDir: (0, node_path_1.join)(TestConstants_1.TEST_CONSTANTS.screenshotDirectory, reportSuite, runId),
    timeout: TestConstants_1.TEST_CONSTANTS.timeouts.test,
    expect: {
        timeout: TestConstants_1.TEST_CONSTANTS.timeouts.expect,
    },
    reporter: [
        [
            "html",
            {
                outputFolder: (0, node_path_1.join)(TestConstants_1.TEST_CONSTANTS.reportDirectories.html, reportSuite, runId),
                open: "never",
            },
        ],
        [
            "./src/reporting/AdvancedJsonReporter.js",
            {
                outputFolder: (0, node_path_1.join)(TestConstants_1.TEST_CONSTANTS.reportDirectories.json, reportSuite),
                runId,
                suite: reportSuite,
            },
        ],
        ["junit", { outputFile: cycleRunId
                ? (0, node_path_1.join)("test-results", "zephyr-cycle", cycleRunId, "zephyr-results.xml")
                : "test-results/zephyr-results.xml" }],
        [
            "./src/reporting/JiraReporter.js",
            {
                outputFolder: "reports/jira",
                dryRun: process.env.JIRA_DRY_RUN,
            },
        ],
        ["list"],
    ],
    use: {
        baseURL: ConfigReader_1.ConfigReader.getBaseUrl(),
        headless: isHeadless,
        viewport: TestConstants_1.TEST_CONSTANTS.viewport,
        actionTimeout: TestConstants_1.TEST_CONSTANTS.timeouts.action,
        navigationTimeout: TestConstants_1.TEST_CONSTANTS.timeouts.navigation,
        trace: "on-first-retry",
        screenshot: "only-on-failure",
    },
    projects: [
        ...browserProjects,
        {
            name: "bdd-chromium",
            testDir: bddTestDir,
            testMatch: "**/*.feature.spec.js",
            retries: projectRetries("chromium"),
            use: {
                ...test_1.devices["Desktop Chrome"],
                headless: isHeadless,
                launchOptions: {
                    slowMo: 300,
                    args: ["--disable-dev-shm-usage"],
                },
                screenshot: "off",
                trace: "off",
            },
        },
        ...browserProjectDefinitions
            .filter(({ name }) => name !== "chromium" && cycleBrowsers.includes(name))
            .map(({ name, device }) => ({
            name: `bdd-${name}`,
            testDir: bddTestDir,
            testMatch: "**/*.feature.spec.js",
            retries: projectRetries(name),
            use: {
                ...test_1.devices[device],
                headless: isHeadless,
                launchOptions: { slowMo },
                screenshot: "off",
                trace: "off",
            },
        })),
    ],
});
