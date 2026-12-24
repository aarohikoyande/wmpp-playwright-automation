"use strict";

const { randomUUID } = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const { defineConfig } = require("@playwright/test");

// Run from the repository root: node .\node_modules\@playwright\test\cli.js test --config tests\offline\playwright.config.js
module.exports = defineConfig({
    testDir: __dirname,
    testMatch: "create-referral-locators.spec.js",
    outputDir: path.join(os.tmpdir(), `wpb-t379-offline-${randomUUID()}`),
    reporter: "list",
    retries: 0,
    use: {
        browserName: "chromium",
        offline: true,
        serviceWorkers: "block",
        screenshot: "off",
        trace: "off",
        video: "off",
    },
});
