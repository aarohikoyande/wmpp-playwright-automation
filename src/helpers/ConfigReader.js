"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigReader = void 0;
const TestConstants_1 = require("../constants/TestConstants");
class ConfigReader {
    static getEnvironment() {
        const value = process.env.TEST_ENV?.trim().toLowerCase();
        const environment = value || TestConstants_1.TEST_CONSTANTS.defaultEnvironment;
        const supportedEnvironment = TestConstants_1.TEST_CONSTANTS.environments.find((candidate) => candidate === environment);
        if (!supportedEnvironment) {
            throw new Error(`Unsupported TEST_ENV "${environment}". Expected one of: ${TestConstants_1.TEST_CONSTANTS.environments.join(", ")}.`);
        }
        return supportedEnvironment;
    }
    static getBaseUrl() {
        const environment = this.getEnvironment();
        const environmentVariable = `BASE_URL_${environment.toUpperCase()}`;
        const configuredUrl = process.env.BASE_URL?.trim() || process.env[environmentVariable]?.trim();
        const environmentBaseUrl = TestConstants_1.TEST_CONSTANTS.environmentBaseUrls[environment];
        const defaultBaseUrl = environment === TestConstants_1.TEST_CONSTANTS.defaultEnvironment
            ? TestConstants_1.TEST_CONSTANTS.defaultBaseUrl
            : undefined;
        const baseUrl = configuredUrl || environmentBaseUrl ||
            defaultBaseUrl;
        if (!baseUrl) {
            throw new Error(`No base URL configured for "${environment}". Set BASE_URL or ${environmentVariable}.`);
        }
        let parsedUrl;
        try {
            parsedUrl = new URL(baseUrl);
        }
        catch {
            throw new Error(`Invalid base URL "${baseUrl}". Set an absolute HTTP or HTTPS URL.`);
        }
        if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
            throw new Error(`Invalid base URL protocol "${parsedUrl.protocol}". Only HTTP and HTTPS are supported.`);
        }
        return parsedUrl.toString();
    }
    static getSettings() {
        return {
            environment: this.getEnvironment(),
            baseUrl: this.getBaseUrl(),
        };
    }
}
exports.ConfigReader = ConfigReader;
