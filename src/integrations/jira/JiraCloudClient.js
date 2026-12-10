"use strict";

const crypto = require("node:crypto");

function requiredValue(value, name) {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`Required Jira configuration ${name} is missing.`);
    }
    return value.trim();
}

function normalizeBaseUrl(value) {
    let url;
    try {
        url = new URL(requiredValue(value, "JIRA_BASE_URL"));
    } catch (error) {
        if (error instanceof Error && error.message.startsWith("Required Jira")) {
            throw error;
        }
        throw new Error("JIRA_BASE_URL must be a valid HTTPS Jira Cloud site URL.");
    }
    if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
    ) {
        throw new Error("JIRA_BASE_URL must be an HTTPS URL without credentials, query, or fragment.");
    }
    return url.toString().replace(/\/+$/, "");
}

function validateProjectKey(value) {
    const projectKey = requiredValue(value, "JIRA_PROJECT_KEY");
    if (!/^[A-Z][A-Z0-9_]*$/.test(projectKey)) {
        throw new Error("JIRA_PROJECT_KEY must be an uppercase Jira project key.");
    }
    return projectKey;
}

function isDryRun(value) {
    if (value === undefined || value === null || String(value).trim() === "") {
        return true;
    }
    const normalized = String(value).trim().toLowerCase();
    if (normalized === "true") {
        return true;
    }
    if (normalized === "false") {
        return false;
    }
    throw new Error("JIRA_DRY_RUN must be either true or false.");
}

function stableAutomationIdentifier({ file, titlePath }) {
    if (typeof file !== "string" || !Array.isArray(titlePath) || titlePath.length === 0) {
        throw new Error("A test file and title path are required to create a Jira automation identifier.");
    }
    const normalizedFile = file.replace(/\\/g, "/");
    const normalizedTitlePath = titlePath.filter(Boolean).join(" › ");
    const hash = crypto
        .createHash("sha256")
        .update(`${normalizedFile}\n${normalizedTitlePath}`)
        .digest("hex")
        .slice(0, 24);
    return `playwright-auto-${hash}`;
}

function redactSecrets(value, environment = process.env) {
    let redacted = String(value ?? "");
    const secrets = Object.entries(environment)
        .filter(([name, secret]) =>
            /(?:PASSWORD|TOKEN|SECRET|USERNAME|EMAIL)/i.test(name) &&
            typeof secret === "string" &&
            secret.length >= 3)
        .map(([, secret]) => secret)
        .sort((left, right) => right.length - left.length);

    for (const secret of secrets) {
        redacted = redacted.split(secret).join("[REDACTED]");
    }
    return redacted;
}

function buildIssueFields(failure, projectKey) {
    const description = [
        `Automation identifier: ${failure.automationId}`,
        `Test title: ${failure.title}`,
        `Browser: ${failure.browser}`,
        `Environment: ${failure.environment}`,
        `Screenshot path: ${failure.screenshotPath || "Not available"}`,
        "",
        "Error message:",
        failure.errorMessage,
        "",
        "Stack trace:",
        failure.stackTrace || "Not available",
    ].join("\n");

    return {
        project: { key: projectKey },
        summary: `[Playwright] ${failure.title}`.slice(0, 255),
        issuetype: { name: "Bug" },
        labels: [failure.automationId],
        description: {
            type: "doc",
            version: 1,
            content: [
                {
                    type: "paragraph",
                    content: [{ type: "text", text: description }],
                },
            ],
        },
    };
}

class JiraCloudClient {
    constructor({ baseUrl, email, apiToken, projectKey, fetchImpl = globalThis.fetch }) {
        this.baseUrl = normalizeBaseUrl(baseUrl);
        this.email = requiredValue(email, "JIRA_EMAIL");
        this.apiToken = requiredValue(apiToken, "JIRA_API_TOKEN");
        this.projectKey = validateProjectKey(projectKey);
        if (typeof fetchImpl !== "function") {
            throw new Error("A fetch implementation is required for Jira requests.");
        }
        this.fetchImpl = fetchImpl;
        this.authorization = `Basic ${Buffer.from(`${this.email}:${this.apiToken}`).toString("base64")}`;
    }

    async requestJson(path, payload, action) {
        let response;
        try {
            response = await this.fetchImpl(`${this.baseUrl}${path}`, {
                method: "POST",
                headers: {
                    Authorization: this.authorization,
                    "Content-Type": "application/json",
                    Accept: "application/json",
                },
                body: JSON.stringify(payload),
            });
        } catch {
            throw new Error(`Jira ${action} request failed before receiving a response.`);
        }

        if (!response.ok) {
            throw new Error(`Jira ${action} failed with HTTP ${response.status}.`);
        }
        try {
            return await response.json();
        } catch {
            throw new Error(`Jira ${action} returned an invalid JSON response.`);
        }
    }

    async checkProjectAccess() {
        let response;
        try {
            response = await this.fetchImpl(
                `${this.baseUrl}/rest/api/3/project/${encodeURIComponent(this.projectKey)}`,
                {
                    method: "GET",
                    headers: {
                        Authorization: this.authorization,
                        Accept: "application/json",
                    },
                    redirect: "error",
                    signal: AbortSignal.timeout(15_000),
                },
            );
        } catch {
            return {
                authenticated: false,
                projectAccessible: false,
                status: null,
                error: "Jira connection request failed before receiving a response.",
            };
        }

        if (response.status === 200) {
            return {
                authenticated: true,
                projectAccessible: true,
                status: response.status,
                error: null,
            };
        }
        if (response.status === 401) {
            return {
                authenticated: false,
                projectAccessible: false,
                status: response.status,
                error: "Jira rejected the configured credentials.",
            };
        }
        if (response.status === 403) {
            return {
                authenticated: true,
                projectAccessible: false,
                status: response.status,
                error: `Jira authenticated the request but denied access to project ${this.projectKey}.`,
            };
        }
        if (response.status === 404) {
            return {
                authenticated: true,
                projectAccessible: false,
                status: response.status,
                error: `Project ${this.projectKey} was not found or is hidden by project permissions.`,
            };
        }
        return {
            authenticated: false,
            projectAccessible: false,
            status: response.status,
            error: `Jira returned an unexpected HTTP response (${response.status}).`,
        };
    }

    async findDuplicate(automationId) {
        const result = await this.requestJson(
            "/rest/api/3/search/jql",
            {
                jql: `project = "${this.projectKey}" AND labels = "${automationId}"`,
                fields: ["key"],
                maxResults: 1,
            },
            "duplicate search",
        );
        if (!Array.isArray(result.issues)) {
            throw new Error("Jira duplicate search response did not contain an issues array.");
        }
        const issueKey = result.issues[0]?.key;
        return typeof issueKey === "string" && issueKey ? issueKey : null;
    }

    async createIssue(failure) {
        const result = await this.requestJson(
            "/rest/api/3/issue",
            { fields: buildIssueFields(failure, this.projectKey) },
            "issue creation",
        );
        if (typeof result.key !== "string" || !result.key) {
            throw new Error("Jira issue creation response did not contain an issue key.");
        }
        return result.key;
    }

    async createIfNotDuplicate(failure) {
        const existingIssueKey = await this.findDuplicate(failure.automationId);
        if (existingIssueKey) {
            return { status: "duplicate", issueKey: existingIssueKey };
        }
        return {
            status: "created",
            issueKey: await this.createIssue(failure),
        };
    }
}

function createJiraCloudClient(environment = process.env, fetchImpl = globalThis.fetch) {
    return new JiraCloudClient({
        baseUrl: environment.JIRA_BASE_URL,
        email: environment.JIRA_EMAIL,
        apiToken: environment.JIRA_API_TOKEN,
        projectKey: environment.JIRA_PROJECT_KEY,
        fetchImpl,
    });
}

module.exports = {
    JiraCloudClient,
    buildIssueFields,
    createJiraCloudClient,
    isDryRun,
    redactSecrets,
    stableAutomationIdentifier,
};
