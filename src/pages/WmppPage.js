"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WmppPage = void 0;
const Action_1 = require("./Action");
class WmppPage extends Action_1.Action {
    logoutLink;
    mainMenu;

    constructor(page) {
        super(page);
        this.logoutLink = page
            .getByRole("link", { name: "Sign out", exact: true })
            .and(page.getByTestId("logout"));
        this.mainMenu = page.getByRole("navigation", { name: "Main Menu" });
    }

    async logout() {
        await this.click(this.logoutLink);
    }

    async isSignedIn() {
        return this.logoutLink.isVisible();
    }

    async isSignInVisible() {
        return this.mainMenu.getByText("Sign In", { exact: true }).isVisible();
    }

    async getOrigin() {
        const url = new URL(this.page.url());
        return url.origin;
    }

    async isHttps() {
        return new URL(this.page.url()).protocol === "https:";
    }

    async hasMfaPrompt() {
        return this.page
            .getByText(/multi-factor|mfa|verification code|one-time|otp/i)
            .first()
            .isVisible()
            .catch(() => false);
    }

    async getNavigationLabels() {
        const navigation = this.page.getByRole("navigation").first();
        if (!(await navigation.isVisible().catch(() => false))) {
            return [];
        }
        return navigation
            .getByRole("link")
            .or(navigation.getByRole("button"))
            .allTextContents();
    }
}
exports.WmppPage = WmppPage;
