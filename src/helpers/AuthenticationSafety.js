"use strict";

const PUBLIC_DEMO_HOST = "the-internet.herokuapp.com";
const PUBLIC_DEMO_ORIGIN = `https://${PUBLIC_DEMO_HOST}`;
const SYNTHETIC_USERNAME = "invalid-user";
const SYNTHETIC_PASSWORD = "invalid-password";

function parseHttpUrl(value, base) {
    let url;
    try {
        url = new URL(value, base);
    } catch {
        throw new Error("Authentication URLs must be valid HTTP or HTTPS URLs.");
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        throw new Error("Authentication URLs must use HTTP or HTTPS without embedded credentials.");
    }
    return url;
}

function isPublicDemoUrl(value) {
    return parseHttpUrl(value).hostname.replace(/\.+$/, "") === PUBLIC_DEMO_HOST;
}

function assertAuthenticationTarget({ configuredUrl, currentUrl, formAction, buttonAction }) {
    const configured = parseHttpUrl(configuredUrl);
    const current = parseHttpUrl(currentUrl);
    if (!isPublicDemoUrl(configured.href)) {
        throw new Error("Credential submission to non-demo authentication hosts is disabled in this suite.");
    }
    if (configured.origin !== PUBLIC_DEMO_ORIGIN) {
        throw new Error("The public authentication demo must use its HTTPS origin.");
    }
    if (current.origin !== configured.origin) {
        throw new Error("Authentication navigation left the configured origin; credentials were not entered.");
    }
    for (const action of [formAction, buttonAction]) {
        const destination = action ? parseHttpUrl(action, current) : null;
        if (!destination || destination.origin !== configured.origin) {
            throw new Error("Authentication form submission targets a different origin; credentials were not entered.");
        }
    }
}

function assertPublicDemoInputs({ username, password, publishedUsername, publishedPassword, synthetic = false }) {
    if (!publishedUsername || !publishedPassword) {
        throw new Error("The public demo credentials could not be verified from the login page.");
    }
    const validUsername = username === publishedUsername ||
        (synthetic && (username === "" || username === SYNTHETIC_USERNAME));
    const validPassword = password === publishedPassword ||
        (synthetic && (password === "" || password === SYNTHETIC_PASSWORD));
    if (!validUsername || !validPassword) {
        throw new Error("Configured credentials do not match the public demo credentials; credentials were not entered.");
    }
}

module.exports = {
    assertAuthenticationTarget,
    assertPublicDemoInputs,
    isPublicDemoUrl,
};
