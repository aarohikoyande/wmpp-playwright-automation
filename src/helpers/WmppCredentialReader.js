"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WmppCredentialReader = void 0;
const ROLE_VARIABLES = Object.freeze({
    LA: Object.freeze({
        username: "WMPP_LA_USERNAME",
        password: "WMPP_LA_PASSWORD",
    }),
    PROVIDER_ADMIN: Object.freeze({
        username: "WMPP_PROVIDER_ADMIN_USERNAME",
        password: "WMPP_PROVIDER_ADMIN_PASSWORD",
    }),
    OFFER_MANAGER: Object.freeze({
        username: "WMPP_OFFER_MANAGER_USERNAME",
        password: "WMPP_OFFER_MANAGER_PASSWORD",
    }),
    QA: Object.freeze({
        username: "WMPP_QA_USERNAME",
        password: "WMPP_QA_PASSWORD",
    }),
});
class WmppCredentialReader {
    static getCredentials(role) {
        if (!Object.prototype.hasOwnProperty.call(ROLE_VARIABLES, role)) {
            throw new Error("Unsupported WMPP role. Supported roles: LA, PROVIDER_ADMIN, OFFER_MANAGER, QA.");
        }
        const variables = ROLE_VARIABLES[role];
        const missingVariables = [variables.username, variables.password].filter((name) => {
            const value = process.env[name];
            return value === undefined || value.trim() === "";
        });
        if (missingVariables.length > 0) {
            throw new Error(`Missing WMPP credential environment variable(s) for ${role}: ${missingVariables.join(", ")}. Configure them in .env or GitHub Actions Secrets.`);
        }
        return {
            username: process.env[variables.username],
            password: process.env[variables.password],
        };
    }
}
exports.WmppCredentialReader = WmppCredentialReader;
