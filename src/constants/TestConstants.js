"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEST_CONSTANTS = void 0;
exports.TEST_CONSTANTS = {
    defaultEnvironment: "development",
    defaultBaseUrl: "https://playwright.dev",
    environments: ["development", "staging", "production", "wmpp", "testing"],
    environmentBaseUrls: {
        testing: "https://app.testing.wmpp.i2ncloud.com",
    },
    viewport: {
        width: 1280,
        height: 720,
    },
    timeouts: {
        test: 45_000,
        expect: 10_000,
        action: 15_000,
        navigation: 60_000,
    },
    screenshotDirectory: "test-results",
    reportDirectories: {
        html: "playwright-report",
        json: "reports/json",
    },
};
