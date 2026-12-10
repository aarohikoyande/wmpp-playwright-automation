"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Action = void 0;
class Action {
    page;
    constructor(page) {
        this.page = page;
    }
    async navigate(url = "/") {
        await this.page.goto(url, { waitUntil: "domcontentloaded" });
    }
    async click(locator) {
        await locator.click();
    }
    async fill(locator, value) {
        await locator.fill(value);
    }
    async getText(locator) {
        return locator.innerText();
    }
    async isVisible(locator) {
        return locator.isVisible();
    }
    async selectOption(locator, value) {
        return locator.selectOption(value);
    }
    async waitForVisible(locator) {
        await locator.waitFor({ state: "visible" });
    }
    async captureScreenshot(path) {
        await this.page.screenshot({ path, fullPage: true });
    }
    async getTitle() {
        return this.page.title();
    }
}
exports.Action = Action;
