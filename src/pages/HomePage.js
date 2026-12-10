"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HomePage = void 0;
const Action_1 = require("./Action");
class HomePage extends Action_1.Action {
    pageHeading;
    navigationMenu;
    logoutControl;
    constructor(page) {
        super(page);
        this.pageHeading = page.getByRole("heading").first();
        this.navigationMenu = page.getByRole("navigation");
        this.logoutControl = page.getByRole("button", { name: /log out|logout|sign out/i })
            .or(page.getByRole("link", { name: /log out|logout|sign out/i }));
    }
    async getPageHeading() {
        return this.getText(this.pageHeading);
    }
    async isNavigationVisible() {
        return this.isVisible(this.navigationMenu);
    }
    async clickNavigationItem(name) {
        await this.click(this.navigationMenu.getByRole("link", { name }));
    }
    async logout() {
        await this.click(this.logoutControl);
    }
    async isDashboardVisible() {
        await this.waitForVisible(this.pageHeading);
        return true;
    }
}
exports.HomePage = HomePage;
