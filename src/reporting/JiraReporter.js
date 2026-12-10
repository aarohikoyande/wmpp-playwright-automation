"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { ConfigReader } = require("../helpers/ConfigReader");
const {
    createJiraCloudClient,
    isDryRun,
    redactSecrets,
    stableAutomationIdentifier,
} = require("../integrations/jira/JiraCloudClient");

function browserNameFor(test) {
    const project = test.parent.project();
    const configuredName = project?.use?.browserName;
    if (typeof configuredName === "string") {
        return configuredName;
    }
    return project?.name || "unknown";
}

function screenshotPathFor(result) {
    const screenshot = result?.attachments?.find((attachment) =>
        attachment.path &&
        (attachment.contentType?.startsWith("image/") ||
            /screenshot/i.test(attachment.name || "")));
    if (!screenshot) {
        return null;
    }
    return path.relative(process.cwd(), path.resolve(screenshot.path)).replace(/\\/g, "/");
}

function buildFailureRecord(test, environment = process.env) {
    const project = test.parent.project();
    const projectName = project?.name || "unknown";
    const titlePath = test.titlePath().filter((part) => part && part !== projectName);
    const finalResult = test.results.at(-1);
    const errors = test.results.flatMap((result) => result.errors || []);
    const rawErrorMessage = errors
        .map((error) => error.message || error.value || "Unknown test error")
        .join("\n\n");
    const rawStackTrace = errors
        .map((error) => error.stack || error.message || error.value || "")
        .filter(Boolean)
        .join("\n\n");

    return {
        automationId: stableAutomationIdentifier({
            file: test.location.file,
            titlePath,
        }),
        title: redactSecrets(test.title, environment),
        browser: browserNameFor(test),
        environment: ConfigReader.getEnvironment(),
        errorMessage: redactSecrets(rawErrorMessage || "Test failed without an error message.", environment),
        stackTrace: redactSecrets(rawStackTrace, environment),
        screenshotPath: screenshotPathFor(finalResult),
    };
}

class JiraReporter {
    constructor(options = {}) {
        this.outputFolder = path.resolve(options.outputFolder || "reports/jira");
        this.dryRun = isDryRun(options.dryRun ?? process.env.JIRA_DRY_RUN);
        this.runId = options.runId || process.env.PLAYWRIGHT_REPORT_RUN_ID || randomUUID();
        this.clientFactory = options.clientFactory || createJiraCloudClient;
        this.suite = undefined;
    }

    onBegin(_config, suite) {
        this.suite = suite;
    }

    printsToStdio() {
        return false;
    }

    async writeFailureReport(failures) {
        await fs.mkdir(this.outputFolder, { recursive: true });
        const reportPath = path.join(this.outputFolder, `${this.runId}-failures.json`);
        await fs.writeFile(
            reportPath,
            `${JSON.stringify({
                runId: this.runId,
                dryRun: this.dryRun,
                failures,
            }, null, 2)}\n`,
            { encoding: "utf8", flag: "wx" },
        );
        return reportPath;
    }

    async onEnd() {
        if (!this.suite) {
            throw new Error("Playwright did not provide the test suite to the Jira reporter.");
        }

        const failures = this.suite
            .allTests()
            .filter((test) => test.outcome() === "unexpected")
            .map((test) => buildFailureRecord(test));

        if (failures.length === 0) {
            process.stdout.write("Jira reporter: no failed tests to report.\n");
            return;
        }

        const reportPath = await this.writeFailureReport(failures);
        if (this.dryRun) {
            process.stdout.write(
                `Jira DRY_RUN=true: captured ${failures.length} failure(s) at ${reportPath}; no Jira requests sent.\n`,
            );
            return;
        }

        const client = this.clientFactory();
        for (const failure of failures) {
            const result = await client.createIfNotDuplicate(failure);
            if (result.status === "duplicate") {
                process.stdout.write(
                    `Jira duplicate skipped for ${failure.automationId} (${result.issueKey}).\n`,
                );
            } else {
                process.stdout.write(
                    `Jira issue created for ${failure.automationId} (${result.issueKey}).\n`,
                );
            }
        }
        process.stdout.write(`Jira failure details saved at ${reportPath}.\n`);
    }
}

module.exports = JiraReporter;
module.exports.buildFailureRecord = buildFailureRecord;
