import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";

const args = process.argv.slice(2);
const overwrite = args.includes("--overwrite");
const paths = args.filter((arg) => arg !== "--overwrite");
if (paths.length !== 2 || args.length !== paths.length + Number(overwrite) ||
    paths.some((arg) => arg.startsWith("--"))) {
    throw new Error("Usage: node scripts/convert-wmpp-csv-to-xlsx.mjs <input.csv> <output.xlsx> [--overwrite]");
}
const [sourcePath, outputPath] = paths.map((value) => path.resolve(value));
if (path.extname(outputPath).toLowerCase() !== ".xlsx") {
    throw new Error("The output workbook must have an .xlsx extension.");
}

const originalHeaders = [
    "Test Name",
    "Priority",
    "Subject",
    "Designer",
    "Description",
    "Pre-requisites",
    "Test Step Name",
    "Step Description",
    "Expected Result",
    "Step Comments",
    "Issues",
    "Status",
    "Test Type",
    "Execution Status",
    "Execution Date",
    "Bug ID",
];

const executionHeaders = [
    "Execution ID", "Run ID", "Test Case ID", "Playwright Test ID", "Module",
    "Scenario", "Automation Status", "Actual Result", "Status", "Browser",
    "Project", "Environment", "Execution Date", "Duration", "Retry",
    "Defect ID", "Evidence Reference", "HTML Report Reference",
    "JSON Report Reference", "Error Summary", "Recorded At",
];

const mappingHeaders = [
    "Test Case ID",
    "Test Name",
    "Playwright Test ID",
    "Automation Status",
    "Mapping Notes",
];

if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source CSV not found: ${sourcePath}`);
}
if (fs.existsSync(outputPath)) {
    const sourceStat = fs.statSync(sourcePath);
    const outputStat = fs.statSync(outputPath);
    if (fs.realpathSync(sourcePath) === fs.realpathSync(outputPath) ||
        (sourceStat.dev === outputStat.dev && sourceStat.ino === outputStat.ino)) {
        throw new Error("The output workbook must not overwrite the source CSV.");
    }
}

const sourceBuffer = fs.readFileSync(sourcePath);
const sourceSha256 = crypto.createHash("sha256").update(sourceBuffer).digest("hex");
const records = parse(sourceBuffer.toString("utf8"), {
    bom: true,
    columns: false,
    relax_column_count: true,
    skip_empty_lines: false,
});

function normalizeRow(row) {
    return originalHeaders.map((_, index) => row[index] ?? "");
}

function isMeaningful(row) {
    return row.some((value) => String(value).trim() !== "");
}

function classifyRow(row, sourceRowNumber) {
    const testName = String(row[0] ?? "").trim();
    const description = String(row[4] ?? "").trim();
    const stepDescription = String(row[7] ?? "").trim();
    const expectedResult = String(row[8] ?? "").trim();

    if (sourceRowNumber === 1) {
        return "header";
    }
    if (testName === "Test Name" && description === "Main Description") {
        return "template";
    }
    if (testName === "Test Name") {
        return "header";
    }
    if (testName.startsWith("Test Name:")) {
        return "import_instruction";
    }
    if (
        testName &&
        (description === "Main Description" ||
            /^Main Description/i.test(description))
    ) {
        return "template";
    }
    if (/^\d{2}_/.test(testName) || /^03_View Referral$/.test(testName)) {
        return "actual_test";
    }
    if (!testName && (stepDescription || expectedResult)) {
        return "step_continuation";
    }
    if (testName) {
        return "actual_test";
    }
    return "blank";
}

const normalizedRows = records.map(normalizeRow);
const dataRows = normalizedRows
    .map((row, index) => ({
        sourceRow: index + 1,
        recordType: classifyRow(row, index + 1),
        row,
    }))
    .filter(({ recordType, row }) =>
        recordType !== "blank" &&
        isMeaningful(row),
    );

const actualTestRows = dataRows.filter(({ recordType }) =>
    recordType === "actual_test",
);
const stepContinuationRows = dataRows.filter(({ recordType }) =>
    recordType === "step_continuation",
);
const importInstructionRows = dataRows.filter(({ recordType }) =>
    recordType === "import_instruction",
);
const templateRows = dataRows.filter(({ recordType }) =>
    recordType === "template",
);

const duplicateId = "16_Referral_Listing_LA";
let duplicateOccurrence = 0;
const mappingRows = [];

for (const { row } of actualTestRows) {
    const testName = String(row[0] ?? "").trim();
    if (testName === duplicateId) {
        duplicateOccurrence += 1;
        mappingRows.push([
            testName,
            testName,
            "",
            "Pending Owner Confirmation",
            `Duplicate test ID occurrence ${duplicateOccurrence}; the duplicate requires test-case owner confirmation. It has not been mapped to automation.`,
        ]);
    }
}

const workbook = new ExcelJS.Workbook();
workbook.creator = "Playwright WMPP Framework";
workbook.created = new Date();
workbook.modified = new Date();
workbook.calcProperties.fullCalcOnLoad = false;
workbook.calcProperties.forceFullCalc = false;
workbook.calcProperties.calcMode = "manual";

function styleHeader(sheet) {
    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1F4E78" },
    };
    header.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    header.height = 32;
}

function wrapAndFreeze(sheet) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.eachRow((row) => {
        row.alignment = { vertical: "top", wrapText: true };
    });
}

function setWidths(sheet, widths) {
    widths.forEach((width, index) => {
        sheet.getColumn(index + 1).width = width;
    });
}

const testCases = workbook.addWorksheet("Test Cases");
testCases.addRow([...originalHeaders, "Source Row", "Record Type"]);
styleHeader(testCases);

for (const { sourceRow, recordType, row } of dataRows) {
    testCases.addRow([...row, sourceRow, recordType]);
}

testCases.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: originalHeaders.length + 2 },
};
setWidths(testCases, [
    38, 12, 34, 22, 48, 42, 18, 52, 52, 24, 20, 16, 18,
    18, 16, 16, 12, 24,
]);
wrapAndFreeze(testCases);
testCases.getColumn(15).numFmt = "yyyy-mm-dd";

const executionResults = workbook.addWorksheet("Execution Results");
executionResults.addRow(executionHeaders);
styleHeader(executionResults);
executionResults.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: executionHeaders.length },
};
setWidths(executionResults, [
    18, 20, 28, 28, 24, 42, 20, 50, 16, 16, 18, 16,
    18, 16, 10, 16, 38, 38, 38, 50, 22,
]);
wrapAndFreeze(executionResults);
executionResults.getColumn(13).numFmt = "yyyy-mm-dd hh:mm:ss";
executionResults.getColumn(21).numFmt = "yyyy-mm-dd hh:mm:ss";

const automationMapping = workbook.addWorksheet("Automation Mapping");
automationMapping.addRow(mappingHeaders);
styleHeader(automationMapping);

for (const row of mappingRows) {
    automationMapping.addRow(row);
}

automationMapping.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: mappingHeaders.length },
};
setWidths(automationMapping, [32, 32, 28, 28, 68]);
wrapAndFreeze(automationMapping);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const buffer = await workbook.xlsx.writeBuffer();
fs.writeFileSync(outputPath, buffer, { flag: overwrite ? "w" : "wx" });

console.log(JSON.stringify({
    sourceCsv: path.resolve(sourcePath),
    sourceSha256,
    outputWorkbook: path.resolve(outputPath),
    actualTestRows: actualTestRows.length,
    stepContinuationRows: stepContinuationRows.length,
    importInstructionRows: importInstructionRows.length,
    templateRows: templateRows.length,
    duplicateTestId: duplicateId,
    duplicateOccurrences: duplicateOccurrence,
    worksheets: workbook.worksheets.map((sheet) => sheet.name),
}, null, 2));
