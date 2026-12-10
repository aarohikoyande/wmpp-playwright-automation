"use strict";

const { Action } = require("./Action");

class ReferralListingPage extends Action {
    constructor(page) {
        super(page);
        this.activeRoute = "/local-authority/referrals/active";
        this.heading = page.getByRole("heading", { name: "Referrals", exact: true }).first();
        this.tabNavigation = page.getByRole("navigation", {
            name: "Referral Listing Categories",
        });
        this.tabs = {
            Saved: this.tabNavigation.getByRole("link", { name: "Saved", exact: true }),
            Active: this.tabNavigation.getByRole("link", { name: "Active", exact: true }),
            Archived: this.tabNavigation.getByRole("link", { name: "Archived", exact: true }),
        };
    }

    async navigateToActive(baseUrl) {
        await this.navigate(new URL(this.activeRoute, baseUrl).toString());
    }

    async isLoaded() {
        return this.isVisible(this.heading);
    }

    async isHeadingVisible() {
        return this.isVisible(this.heading);
    }

    async getVisibleTabNames() {
        const tabNames = [];
        for (const [name, tab] of Object.entries(this.tabs)) {
            if (await tab.isVisible()) {
                tabNames.push((await tab.innerText()).trim());
            }
        }
        return tabNames;
    }

    async clickTab(name) {
        if (!Object.prototype.hasOwnProperty.call(this.tabs, name)) {
            throw new Error(`Unsupported referral tab "${name}".`);
        }
        await this.click(this.tabs[name]);
    }

    async isTabSelected(name) {
        if (!Object.prototype.hasOwnProperty.call(this.tabs, name)) {
            throw new Error(`Unsupported referral tab "${name}".`);
        }
        return (await this.tabs[name].getAttribute("aria-current")) === "page";
    }

    async getCurrentRoute() {
        return new URL(this.page.url()).pathname;
    }

    async getSelectedTabName() {
        const currentRoute = await this.getCurrentRoute();
        for (const [name, tab] of Object.entries(this.tabs)) {
            const href = await tab.getAttribute("href");
            if (!href) {
                throw new Error(`Referral tab "${name}" has no href.`);
            }
            if (new URL(href, this.page.url()).pathname === currentRoute) {
                return name;
            }
        }
        throw new Error(`No referral tab matches the current route "${currentRoute}".`);
    }

    async getCurrentRouteAndSelectedTab() {
        return {
            route: await this.getCurrentRoute(),
            selectedTab: await this.getSelectedTabName(),
        };
    }
}

module.exports = { ReferralListingPage };
