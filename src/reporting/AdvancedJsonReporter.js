"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const { appendExecutionResults } = require("./ExcelExecutionReporter");
const IMPACT_LEVELS = ["critical", "serious", "moderate", "minor"];
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isFormattedViolation(value) {
    if (!isRecord(value)) {
        return false;
    }
    return (typeof value.id === "string" &&
        typeof value.impact === "string" &&
        Array.isArray(value.wcagTags) &&
        value.wcagTags.every((tag) => typeof tag === "string") &&
        Array.isArray(value.wcagCriteria) &&
        value.wcagCriteria.every((criterion) => typeof criterion === "string") &&
        typeof value.description === "string" &&
        typeof value.help === "string" &&
        typeof value.helpUrl === "string" &&
        Array.isArray(value.suggestedRemediation) &&
        value.suggestedRemediation.every((remediation) => typeof remediation === "string") &&
        Array.isArray(value.nodes) &&
        value.nodes.every((node) => isRecord(node) &&
            typeof node.html === "string" &&
            Array.isArray(node.selectors) &&
            node.selectors.every((selector) => typeof selector === "string") &&
            typeof node.failureSummary === "string"));
}
function isAccessibilityReport(value) {
    if (!isRecord(value)) {
        return false;
    }
    const impactBreakdown = value.impactBreakdown;
    if (!isRecord(impactBreakdown)) {
        return false;
    }
    return (Array.isArray(value.tags) &&
        value.tags.every((tag) => typeof tag === "string") &&
        Array.isArray(value.exclusions) &&
        isRecord(value.axeResults) &&
        typeof value.violationCount === "number" &&
        typeof value.affectedNodeCount === "number" &&
        IMPACT_LEVELS.every((impact) => typeof impactBreakdown[impact] === "number") &&
        typeof value.incompleteCount === "number" &&
        Array.isArray(value.violations) &&
        value.violations.every(isFormattedViolation));
}
function serializeError(error) {
    return {
        message: error.message ?? error.value ?? "Unknown test error",
        stack: error.stack,
        snippet: error.snippet,
        location: error.location
            ? {
                file: (0, node_path_1.relative)(process.cwd(), error.location.file).replace(/\\/g, "/"),
                line: error.location.line,
                column: error.location.column,
            }
            : undefined,
    };
}
function serializeAttachment(attachment, attempt) {
    return {
        name: attachment.name,
        contentType: attachment.contentType,
        attempt,
        path: attachment.path
            ? (0, node_path_1.relative)(process.cwd(), (0, node_path_1.resolve)(attachment.path)).replace(/\\/g, "/")
            : null,
        embedded: attachment.body !== undefined,
        sizeBytes: attachment.body?.byteLength ?? null,
    };
}
function classifyTest(test) {
    const file = test.location.file.replace(/\\/g, "/");
    if (file.includes("/tests/accessibility/")) {
        return "accessibility";
    }
    if (file.includes("/tests/functional/")) {
        return "functional";
    }
    if (file.includes("/tests/browser/")) {
        return "browser";
    }
    return "other";
}
function getTestOutcome(test) {
    const lastResult = test.results.at(-1);
    if (test.outcome() === "skipped") {
        return "skipped";
    }
    if (lastResult?.status === "timedOut") {
        return "timedOut";
    }
    if (test.outcome() === "flaky") {
        return "flaky";
    }
    if (lastResult?.status === "interrupted") {
        return "interrupted";
    }
    return test.outcome() === "unexpected" ? "failed" : "passed";
}
function getBrowserName(test) {
    const project = test.parent.project();
    const projectName = project?.name ?? "default";
    const configuredBrowser = project?.use.browserName;
    return {
        browserName: typeof configuredBrowser === "string" ? configuredBrowser : projectName,
        projectName,
    };
}
async function getAccessibilityReport(test, result) {
    const attachment = result?.attachments.find((candidate) => candidate.name === "accessibility-results.json");
    if (!attachment) {
        return undefined;
    }
    const body = attachment.body
        ? attachment.body.toString("utf8")
        : attachment.path
            ? await (0, promises_1.readFile)(attachment.path, "utf8")
            : undefined;
    if (body === undefined) {
        throw new Error(`Accessibility attachment for "${test.title}" has no readable body or path.`);
    }
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch (error) {
        throw new Error(`Accessibility attachment for "${test.title}" is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isAccessibilityReport(parsed)) {
        throw new Error(`Accessibility attachment for "${test.title}" does not match the expected report schema.`);
    }
    return parsed;
}
async function serializeTest(test) {
    const { browserName, projectName } = getBrowserName(test);
    const titlePath = test.titlePath().filter((part) => part && part !== projectName);
    const results = test.results;
    const firstResult = results[0];
    const lastResult = results.at(-1);
    const annotations = test.annotations.map(({ type, description }) => ({
        type,
        description,
    }));
    const annotatedDescription = annotations.find((annotation) => annotation.type === "description" && annotation.description)?.description;
    const context = test
        .parent
        .titlePath()
        .filter((part) => part &&
        part !== projectName &&
        !/\.(?:spec|test)\.[cm]?[jt]sx?$/.test(part))
        .join(" › ");
    const attempts = results.map((result) => ({
        retry: result.retry,
        status: result.status,
        durationMs: result.duration,
        startTime: result.startTime.toISOString(),
        errors: result.errors.map(serializeError),
        attachments: result.attachments.map((attachment) => serializeAttachment(attachment, result.retry)),
    }));
    return {
        id: test.id,
        name: test.title,
        description: annotatedDescription ?? (context || test.title),
        fullTitle: titlePath.join(" › "),
        category: classifyTest(test),
        status: getTestOutcome(test),
        expectedStatus: test.expectedStatus,
        browserName,
        projectName,
        file: (0, node_path_1.relative)(process.cwd(), test.location.file).replace(/\\/g, "/"),
        line: test.location.line,
        column: test.location.column,
        startTime: firstResult?.startTime.toISOString() ?? null,
        endTime: lastResult
            ? new Date(lastResult.startTime.getTime() + lastResult.duration).toISOString()
            : null,
        durationMs: results.reduce((duration, result) => duration + result.duration, 0),
        tags: [...test.tags],
        annotations,
        errors: results.flatMap((result) => result.errors.map(serializeError)),
        attachments: attempts.flatMap((attempt) => attempt.attachments),
        attempts,
        accessibilityReport: await getAccessibilityReport(test, lastResult),
    };
}
function createImpactCounts() {
    return { critical: 0, serious: 0, moderate: 0, minor: 0 };
}
function createAccessibilityCounts() {
    return {
        scanCount: 0,
        totalRuleViolations: 0,
        affectedNodeCount: 0,
        ruleIds: new Set(),
        impactBreakdown: createImpactCounts(),
    };
}
function addViolation(counts, violation) {
    counts.totalRuleViolations += 1;
    counts.affectedNodeCount += violation.nodes.length;
    counts.ruleIds.add(violation.id);
    const impact = violation.impact.toLowerCase();
    if (IMPACT_LEVELS.includes(impact)) {
        counts.impactBreakdown[impact] += 1;
    }
}
function serializeCounts(counts) {
    return {
        totalRuleViolations: counts.totalRuleViolations,
        affectedNodeCount: counts.affectedNodeCount,
        uniqueRuleCount: counts.ruleIds.size,
        uniqueRuleIds: [...counts.ruleIds].sort(),
        impactBreakdown: counts.impactBreakdown,
    };
}
function summarizeAccessibility(tests) {
    const allCounts = createAccessibilityCounts();
    const byCriterion = new Map();
    const byBrowser = new Map();
    for (const test of tests) {
        const report = test.accessibilityReport;
        if (!report) {
            continue;
        }
        let browserCounts = byBrowser.get(test.browserName);
        if (!browserCounts) {
            browserCounts = createAccessibilityCounts();
            byBrowser.set(test.browserName, browserCounts);
        }
        browserCounts.scanCount += 1;
        for (const violation of report.violations) {
            addViolation(allCounts, violation);
            addViolation(browserCounts, violation);
            const criteria = violation.wcagCriteria.length > 0 ? violation.wcagCriteria : ["Unmapped"];
            for (const criterion of criteria) {
                let criterionCounts = byCriterion.get(criterion);
                if (!criterionCounts) {
                    criterionCounts = createAccessibilityCounts();
                    byCriterion.set(criterion, criterionCounts);
                }
                addViolation(criterionCounts, violation);
            }
        }
    }
    return {
        totalRuleViolations: allCounts.totalRuleViolations,
        uniqueRuleCount: allCounts.ruleIds.size,
        uniqueRuleIds: [...allCounts.ruleIds].sort(),
        affectedNodeCount: allCounts.affectedNodeCount,
        impactBreakdown: allCounts.impactBreakdown,
        byCriterion: Object.fromEntries([...byCriterion.entries()]
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([criterion, counts]) => [
            criterion,
            {
                totalRuleViolations: counts.totalRuleViolations,
                affectedNodeCount: counts.affectedNodeCount,
                ruleIds: [...counts.ruleIds].sort(),
            },
        ])),
        byBrowser: Object.fromEntries([...byBrowser.entries()].map(([browser, counts]) => [
            browser,
            {
                ...serializeCounts(counts),
                scans: counts.scanCount,
            },
        ])),
    };
}
function summarizeTests(tests) {
    const summary = {
        total: tests.length,
        passed: 0,
        failed: 0,
        skipped: 0,
        flaky: 0,
        interrupted: 0,
        totalTestDurationMs: 0,
    };
    for (const test of tests) {
        summary[test.status] += 1;
        summary.totalTestDurationMs += test.durationMs;
    }
    return summary;
}
function summarizeBrowsers(tests) {
    const byBrowser = new Map();
    for (const test of tests) {
        const existing = byBrowser.get(test.browserName) ?? [];
        existing.push(test);
        byBrowser.set(test.browserName, existing);
    }
    return Object.fromEntries([...byBrowser.entries()].map(([browserName, browserTests]) => [
        browserName,
        {
            ...summarizeTests(browserTests),
            accessibility: summarizeAccessibility(browserTests),
            errorDetails: browserTests.flatMap((test) => test.errors.map((error) => ({
                testId: test.id,
                testName: test.name,
                file: test.file,
                line: test.line,
                column: test.column,
                ...error,
            }))),
        },
    ]));
}
class AdvancedJsonReporter {
    options;
    suite;
    constructor(options) {
        this.options = options;
    }
    onBegin(_config, suite) {
        this.suite = suite;
    }
    printsToStdio() {
        return false;
    }
    async onEnd(result) {
        try {
            if (!this.suite) {
                throw new Error("Playwright did not provide the test suite to the JSON reporter.");
            }
            const tests = await Promise.all(this.suite.allTests().map(serializeTest));
            const finishedAt = new Date(result.startTime.getTime() + result.duration);
            const report = {
                schemaVersion: 1,
                runId: this.options.runId,
                suite: this.options.suite,
                runStatus: result.status,
                startedAt: result.startTime.toISOString(),
                finishedAt: finishedAt.toISOString(),
                executionDurationMs: result.duration,
                summary: summarizeTests(tests),
                browsers: summarizeBrowsers(tests),
                accessibility: {
                    summary: summarizeAccessibility(tests.filter((test) => test.category === "accessibility")),
                    scans: tests
                        .filter((test) => test.category === "accessibility" &&
                        test.accessibilityReport !== undefined)
                        .map((test) => ({
                        testId: test.id,
                        testName: test.name,
                        browserName: test.browserName,
                        file: test.file,
                        status: test.status,
                        report: test.accessibilityReport,
                    })),
                },
                results: {
                    functional: tests.filter((test) => test.category === "functional"),
                    accessibility: tests.filter((test) => test.category === "accessibility"),
                    browser: tests.filter((test) => test.category === "browser"),
                    other: tests.filter((test) => test.category === "other"),
                },
            };
            await (0, promises_1.mkdir)(this.options.outputFolder, { recursive: true });
            const outputPath = (0, node_path_1.resolve)(this.options.outputFolder, `${this.options.runId}-results.json`);
            const temporaryPath = `${outputPath}.tmp`;
            await (0, promises_1.writeFile)(temporaryPath, JSON.stringify(report, null, 2), {
                encoding: "utf8",
                flag: "wx",
            });
            await (0, promises_1.rename)(temporaryPath, outputPath);
            process.stdout.write(`Advanced JSON report: ${outputPath}\n`);
            try {
                const excelResult = await appendExecutionResults(report, {
                    workbookPath: (0, node_path_1.resolve)(
                        process.cwd(),
                        "test-data",
                        "wmpp",
                        "WMPP_LA_Test_Repository.xlsx",
                    ),
                    outputPath: (0, node_path_1.resolve)(
                        process.cwd(),
                        "reports",
                        "excel",
                        this.options.suite,
                        `${this.options.runId}-results.xlsx`,
                    ),
                    runId: this.options.runId,
                    jsonReportReference: (0, node_path_1.relative)(
                        process.cwd(),
                        outputPath,
                    ).replace(/\\/g, "/"),
                    htmlReportReference: "",
                });
                process.stdout.write(
                    `Excel execution results: ${excelResult.workbookPath} (${excelResult.appendedCount} appended, ${excelResult.skippedCount} unmatched).\n`,
                );
            }
            catch (excelError) {
                process.stderr.write(
                    `Excel execution results were not updated: ${excelError instanceof Error ? excelError.message : String(excelError)}\n`,
                );
            }
        }
        catch (error) {
            process.stderr.write(`Failed to write the advanced Playwright JSON report: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
            return { status: "failed" };
        }
    }
}
module.exports = AdvancedJsonReporter;
