"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LoginPage = void 0;
const Action_1 = require("./Action");
class LoginPage extends Action_1.Action {
    usernameInput;
    passwordInput;
    loginButton;
    applicationSignInButton;
    cognitoUsernameInput;
    cognitoPasswordInput;
    cognitoSignInButton;
    errorMessage;
    constructor(page) {
        super(page);
        this.usernameInput = page.getByLabel(/username|email/i);
        this.passwordInput = page.getByLabel(/password/i);
        this.loginButton = page.getByRole("button", { name: /log in|login|sign in/i });
        this.applicationSignInButton = page.getByRole("button", {
            name: "Sign In",
            exact: true,
        });
        this.cognitoUsernameInput = page.locator("#signInFormUsername:visible");
        this.cognitoPasswordInput = page.locator("#signInFormPassword:visible");
        this.cognitoSignInButton = page.getByRole("button", {
            name: "submit",
            exact: true,
        });
        this.errorMessage = page
            .getByRole("alert")
            .or(page.getByRole("region", { name: "Messages" }).locator("#flash"));
    }
    async startApplicationSignIn() {
        await this.click(this.applicationSignInButton);
    }
    async isApplicationSignInVisible() {
        return this.isVisible(this.applicationSignInButton);
    }
    async isCognitoLoginFormVisible() {
        return ((await this.isVisible(this.cognitoUsernameInput)) &&
            (await this.isVisible(this.cognitoPasswordInput)) &&
            (await this.isVisible(this.cognitoSignInButton)));
    }
    async loginWithCognito(username, password) {
        await this.fill(this.cognitoUsernameInput, username);
        await this.fill(this.cognitoPasswordInput, password);
        await this.click(this.cognitoSignInButton);
    }
    async login(username, password) {
        await this.fill(this.usernameInput, username);
        await this.fill(this.passwordInput, password);
        await this.click(this.loginButton);
    }
    async isLoginFormVisible() {
        return ((await this.isVisible(this.usernameInput)) &&
            (await this.isVisible(this.passwordInput)) &&
            (await this.isVisible(this.loginButton)));
    }
    async isErrorMessageVisible() {
        return this.isVisible(this.errorMessage);
    }
    async getErrorMessage() {
        return this.getText(this.errorMessage);
    }
}
exports.LoginPage = LoginPage;
