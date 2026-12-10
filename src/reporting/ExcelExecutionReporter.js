"use strict";

const fs = require("node:fs");
const fsPromises = require("node:fs/promises");
const path = require("node:path");
const ExcelJS = require("exceljs");

const EXECUTION_HEADERS = [
    "Execution ID",
    "Run ID",
    "Test Case ID",
    "Playwright Test ID",
    "Module",
    "Scenario",
    "Automation Status",
    "Actual Result",
    "Status",
    "Browser",
    "Project",
    "Environment",
    "Execution Date",
    "Duration",
    "Retry",
    "Defect ID",
    "Evidence Reference",
    "HTML Report Reference",
    "JSON Report Reference",
    "Error Summary",
    "Recorded At",
];

function normalizeStatus(status) {
    const values = {
        passed: "Passed",
        failed: "Failed",
        skipped: "Skipped",
        timedOut: "Timed Out",
        interrupted: "Interrupted",
        flaky: "Passed",
    };
    return values[status] ?? "Interrupted";
}

function sanitizeText(value, fallback = "") {
    if (typeof value !== "string") {
        return fallback;
    }
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
}

function retryCount(test) {
    if (!Array.isArray(test.attempts)) {
        return 0;
    }
    return test.attempts.reduce(
        (maximum, attempt) => Math.max(maximum, Number(attempt.retry) || 0),
        0,
    );
}

function evidenceReferences(test) {
    if (!Array.isArray(test.attachments)) {
        return "";
    }
    return test.attachments
        .map((attachment) => sanitizeText(attachment.path))
        .filter((attachmentPath) => attachmentPath !== "")
        .filter((attachmentPath, index, paths) => paths.indexOf(attachmentPath) === index)
        .join("; ");
}

function errorSummary(test) {
    if (!Array.isArray(test.errors) || test.errors.length === 0) {
        return "";
    }
    return test.errors
        .map((error) => sanitizeText(error.message))
        .filter((message) => message !== "")
        .join(" | ")
        .slice(0, 4000);
}

function actualResult(test) {
    const errors = errorSummary(test);
    if (errors) {
        return errors;
    }
    if (test.status === "passed" || test.status === "flaky") {
        return "Test passed.";
    }
    if (test.status === "skipped") {
        return "Test skipped.";
    }
    return `Test ${normalizeStatus(test.status).toLowerCase()}.`;
}

function flattenReporterTests(report) {
    if (!report || typeof report !== "object") {
        return [];
    }
    const categories = ["functional", "accessibility", "browser", "other"];
    return categories.flatMap((category) => {
        const tests = report.results?.[category];
        return Array.isArray(tests) ? tests : [];
    });
}

function readHeaderValues(sheet) {
    return sheet.getRow(1).values.slice(1);
}

function readMappings(sheet) {
    const headers = readHeaderValues(sheet);
    const columnByName = new Map(
        headers.map((header, index) => [sanitizeText(header), index + 1]),
    );
    const mappings = [];

    sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) {
            return;
        }
        const testCaseId = sanitizeText(
            row.getCell(columnByName.get("Test Case ID") || 1).value,
        );
        const testName = sanitizeText(
            row.getCell(columnByName.get("Test Name") || 2).value,
        );
        const playwrightTestId = sanitizeText(
            row.getCell(columnByName.get("Playwright Test ID") || 3).value,
        );
        const automationStatus = sanitizeText(
            row.getCell(columnByName.get("Automation Status") || 4).value,
        );

        if (
            testCaseId &&
            testCaseId !== "16_Referral_Listing_LA" &&
            automationStatus === "Automated" &&
            (testName || playwrightTestId)
        ) {
            mappings.push({
                testCaseId,
                testName,
                playwrightTestId,
            });
        }
    });

    return mappings;
}

function mappingMatchesTest(mapping, test) {
    const identifiers = [
        sanitizeText(test.id),
        sanitizeText(test.name),
        sanitizeText(test.fullTitle),
    ].filter(Boolean);
    const configuredIdentifiers = mapping.playwrightTestId
        .split(";")
        .map((identifier) => sanitizeText(identifier))
        .filter(Boolean);

    if (mapping.testName && identifiers.includes(mapping.testName)) {
        return true;
    }

    return configuredIdentifiers.some((identifier) =>
        identifiers.some((candidate) =>
            candidate === identifier ||
            candidate.includes(identifier) ||
            identifier.includes(candidate),
        ),
    );
}

function executionId(runId, test, mapping, attemptIndex) {
    const browser = sanitizeText(test.browserName, "unknown");
    const project = sanitizeText(test.projectName, "unknown");
    return [
        sanitizeText(runId, "unknown-run"),
        sanitizeText(test.id, "unknown-test"),
        sanitizeText(mapping.testCaseId, "unknown-case"),
        sanitizeText(browser, "unknown"),
        sanitizeText(project, "unknown"),
        String(attemptIndex),
    ].join("|");
}

async function appendExecutionResults(report, options = {}) {
    const workbookPath = path.resolve(
        options.workbookPath ||
        path.join(process.cwd(), "test-data", "wmpp", "WMPP_LA_Test_Repository.xlsx"),
    );

    if (!fs.existsSync(workbookPath)) {
        throw new Error(`Execution workbook not found: ${workbookPath}`);
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(workbookPath);

    const executionSheet = workbook.getWorksheet("Execution Results");
    const mappingSheet = workbook.getWorksheet("Automation Mapping");
    if (!executionSheet || !mappingSheet) {
        throw new Error("Execution Results or Automation Mapping worksheet is missing.");
    }

    const existingHeaders = readHeaderValues(executionSheet);
    if (existingHeaders.length !== EXECUTION_HEADERS.length ||
        existingHeaders.some((header, index) =>
            sanitizeText(header) !== EXECUTION_HEADERS[index],
        )) {
        throw new Error("Execution Results worksheet headers do not match the expected schema.");
    }

    const mappings = readMappings(mappingSheet);
    if (mappings.length === 0) {
        return {
            workbookPath,
            appendedCount: 0,
            skippedCount: flattenReporterTests(report).length,
            reason: "No confirmed Automated mappings found.",
        };
    }

    const runId = sanitizeText(report?.runId, options.runId);
    const environment = sanitizeText(
        process.env.TEST_ENV || process.env.ENVIRONMENT,
        "unknown",
    );
    const existingIds = new Set();
    executionSheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) {
            existingIds.add(sanitizeText(row.getCell(1).value));
        }
    });

    let appendedCount = 0;
    let skippedCount = 0;
    const recordedAt = new Date().toISOString();
    const htmlReportReference = sanitizeText(options.htmlReportReference);
    const jsonReportReference = sanitizeText(options.jsonReportReference);
    const tests = flattenReporterTests(report);

    for (const test of tests) {
        const mapping = mappings.find((candidate) => mappingMatchesTest(candidate, test));
        if (!mapping) {
            skippedCount += 1;
            continue;
        }

        const retry = retryCount(test);
        const attemptCount = Array.isArray(test.attempts) && test.attempts.length > 0
            ? test.attempts.length
            : 1;

        for (let attemptIndex = 0; attemptIndex < attemptCount; attemptIndex += 1) {
            const id = executionId(runId, test, mapping, attemptIndex);
            if (existingIds.has(id)) {
                continue;
            }

            const attempt = test.attempts?.[attemptIndex];
            const attemptStatus = attempt?.status || test.status;
            const status = normalizeStatus(
                test.status === "timedOut" || test.status === "interrupted"
                    ? test.status
                    : attemptStatus,
            );

            executionSheet.addRow([
                id,
                runId,
                mapping.testCaseId,
                sanitizeText(test.name),
                sanitizeText(test.category),
                sanitizeText(test.fullTitle || test.name),
                mappingStatusFromAutomationStatus(mapping),
                actualResult(test),
                status,
                sanitizeText(test.browserName, "unknown"),
                sanitizeText(test.projectName, "unknown"),
                environment,
                sanitizeText(test.startTime),
                Number(test.durationMs) || 0,
                retry,
                "",
                evidenceReferences(test),
                htmlReportReference,
                jsonReportReference,
                errorSummary(test),
                recordedAt,
            ]);
            existingIds.add(id);
            appendedCount += 1;
        }
    }

    if (appendedCount === 0) {
        return { workbookPath, appendedCount: 0, skippedCount };
    }

    const directory = path.dirname(workbookPath);
    await fsPromises.mkdir(directory, { recursive: true });
    const temporaryPath = path.join(
        directory,
        `.${path.basename(workbookPath)}.${process.pid}.${Date.now()}.tmp.xlsx`,
    );

    await workbook.xlsx.writeFile(temporaryPath);
    const backupPath = `${workbookPath}.${process.pid}.${Date.now()}.backup.xlsx`;
    try {
        await fsPromises.rename(workbookPath, backupPath);
        try {
            await fsPromises.rename(temporaryPath, workbookPath);
        }
        catch (error) {
            await fsPromises.rename(backupPath, workbookPath).catch(() => {});
            throw error;
        }
        await fsPromises.rm(backupPath, { force: true }).catch(() => {});
    }
    catch (error) {
        await fsPromises.rm(temporaryPath, { force: true }).catch(() => {});
        throw error;
    }

    return { workbookPath, appendedCount, skippedCount };
}

function mappingStatusFromAutomationStatus(_mapping) {
    return "Automated";
}

module.exports = {
    EXECUTION_HEADERS,
    normalizeStatus,
    appendExecutionResults,
};
