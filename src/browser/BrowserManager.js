"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BrowserManager = void 0;
const test_1 = require("@playwright/test");
const TestConstants_1 = require("../constants/TestConstants");
class BrowserManager {
    browser;
    context;
    getBrowserType(name) {
        if (name === "firefox") {
            return test_1.firefox;
        }
        if (name === "webkit") {
            return test_1.webkit;
        }
        return test_1.chromium;
    }
    async launch(name, launchOptions = {}) {
        this.browser = await this.getBrowserType(name).launch({
            headless: true,
            ...launchOptions,
        });
        return this.browser;
    }
    async createContext(options = {}) {
        if (!this.browser) {
            throw new Error("Launch a browser before creating a context.");
        }
        this.context = await this.browser.newContext({
            viewport: TestConstants_1.TEST_CONSTANTS.viewport,
            ...options,
        });
        return this.context;
    }
    async closeContext() {
        await this.context?.close();
        this.context = undefined;
    }
    async close() {
        await this.closeContext();
        await this.browser?.close();
        this.browser = undefined;
    }
}
exports.BrowserManager = BrowserManager;
