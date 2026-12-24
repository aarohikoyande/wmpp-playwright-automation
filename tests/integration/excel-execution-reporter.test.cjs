const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const ExcelJS = require("exceljs");
const {
    appendExecutionResults,
    normalizeStatus,
    EXECUTION_HEADERS,
} = require("../../src/reporting/ExcelExecutionReporter");

async function createWorkbook(directory) {
    const workbookPath = path.join(directory, "repository.xlsx");
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Test Cases");
    workbook.addWorksheet("Execution Results").addRow(EXECUTION_HEADERS);
    const mapping = workbook.addWorksheet("Automation Mapping");
    mapping.addRow(["Test Case ID", "Test Name", "Playwright Test ID", "Automation Status", "Mapping Notes"]);
    mapping.addRow([
        "01_Referral_Listing_LA",
        "01_Referral_Listing_LA",
        "WMPP-MOCK-001",
        "Automated",
        "Unit-test mapping",
    ]);
    await workbook.xlsx.writeFile(workbookPath);
    return workbookPath;
}

function mockReport(status = "passed") {
    return {
        runId: "unit-run",
        results: {
            functional: [{
                id: "playwright-id",
                name: "WMPP-MOCK-001",
                fullTitle: "WMPP Local Authority › WMPP-MOCK-001",
                category: "functional",
                status,
                browserName: "chromium",
                projectName: "chromium",
                startTime: "2026-11-30T18:00:00.000Z",
                durationMs: 1250,
                attempts: [{
                    retry: 1,
                    status,
                    durationMs: 1250,
                }],
                attachments: [{
                    name: "screenshot",
                    path: "test-results/unit/example.png",
                }],
                errors: status === "failed"
                    ? [{ message: "Mock failure" }]
                    : [],
            }],
        },
    };
}

async function run() {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wmpp-excel-test-"));

    {
        const passedWorkbook = await createWorkbook(directory);
        const sourceHash = crypto.createHash("sha256").update(fs.readFileSync(passedWorkbook)).digest("hex");
        const outputPath = path.join(directory, "first-results.xlsx");
        for (const [input, expected] of [
            ["passed", "Passed"],
            ["failed", "Failed"],
            ["skipped", "Skipped"],
            ["timedOut", "Timed Out"],
            ["interrupted", "Interrupted"],
        ]) {
            assert.equal(normalizeStatus(input), expected);
        }

        const first = await appendExecutionResults(mockReport("passed"), {
            workbookPath: passedWorkbook,
            outputPath,
            runId: "unit-run",
            jsonReportReference: "reports/json/unit/results.json",
        });
        assert.equal(first.appendedCount, 1);

        const repeated = await appendExecutionResults(mockReport("passed"), {
            workbookPath: outputPath,
            outputPath: path.join(directory, "repeated-results.xlsx"),
            runId: "unit-run",
        });
        assert.equal(repeated.appendedCount, 0);

        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.readFile(outputPath);
        assert.equal(workbook.worksheets.map((sheet) => sheet.name).join(","),
            "Test Cases,Execution Results,Automation Mapping");
        const execution = workbook.getWorksheet("Execution Results");
        assert.equal(execution.rowCount, 2);
        assert.equal(execution.getRow(2).getCell(9).value, "Passed");
        assert.equal(crypto.createHash("sha256").update(fs.readFileSync(passedWorkbook)).digest("hex"), sourceHash);

        await assert.rejects(appendExecutionResults(mockReport(), {
            workbookPath: passedWorkbook,
            outputPath: passedWorkbook,
        }), /must not overwrite/);
        await assert.rejects(appendExecutionResults(mockReport(), {
            workbookPath: passedWorkbook,
            outputPath,
        }), /EEXIST/);
        const aliasPath = path.join(directory, "source-alias.xlsx");
        fs.linkSync(passedWorkbook, aliasPath);
        await assert.rejects(appendExecutionResults(mockReport(), {
            workbookPath: passedWorkbook,
            outputPath: aliasPath,
        }), /EEXIST/);
        assert.equal(crypto.createHash("sha256").update(fs.readFileSync(passedWorkbook)).digest("hex"), sourceHash);

        const missing = await appendExecutionResults(mockReport("failed"), {
            workbookPath: path.join(directory, "missing.xlsx"),
            outputPath: path.join(directory, "missing-results.xlsx"),
        }).then(
            () => null,
            (error) => error,
        );
        assert.match(missing.message, /Execution workbook not found/);

        const corruptWorkbookPath = path.join(directory, "corrupt.xlsx");
        fs.writeFileSync(corruptWorkbookPath, "not-an-xlsx");
        const corrupt = await appendExecutionResults(mockReport("failed"), {
            workbookPath: corruptWorkbookPath,
            outputPath: path.join(directory, "corrupt-results.xlsx"),
        }).then(
            () => null,
            (error) => error,
        );
        assert.ok(corrupt);

        console.log(`Excel execution reporter unit checks passed. Temporary files: ${directory}`);
    }
}

run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
