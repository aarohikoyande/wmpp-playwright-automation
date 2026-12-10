import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { config as loadDotenv } from "dotenv";

const DEFAULT_BASE_URL = "https://api.zephyrscale.smartbear.com/v2";
const IMPORT_PATH = "/automations/executions/junit";
const WORKBOOK_PATH = path.join(
  process.cwd(),
  "test-data",
  "wmpp",
  "WMPP_LA_Test_Repository.xlsx",
);
const JUNIT_REPORT_PATH = path.join(
  process.cwd(),
  "test-results",
  "zephyr-results.xml",
);
const DRY_RUN_REPORT_DIRECTORY = path.join(
  process.cwd(),
  "reports",
  "zephyr",
);

function decodeXmlAttribute(value) {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (entity, value) => {
      if (value === "amp") return "&";
      if (value === "lt") return "<";
      if (value === "gt") return ">";
      if (value === "quot") return '"';
      if (value === "apos") return "'";
      if (value.startsWith("#x")) {
        return String.fromCodePoint(Number.parseInt(value.slice(2), 16));
      }
      return String.fromCodePoint(Number.parseInt(value.slice(1), 10));
    },
  );
}

function escapeXmlAttribute(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&apos;");
}

function zephyrKeyPattern(projectKey) {
  const escapedProjectKey = projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escapedProjectKey}-T\\d+$`);
}

function rowIdentifiers(mapping) {
  return [mapping.testName, ...mapping.playwrightTestId.split(";")]
    .map((value) => value.trim())
    .filter(Boolean);
}

function mapJUnitXmlWithSummary(xml, mappings, projectKey) {
  const trimmedXml = xml.trim();
  const rootMatch = trimmedXml.match(
    /^(?:<\?xml\b[\s\S]*?\?>\s*)?<(testsuites|testsuite)\b/,
  );
  if (
    !rootMatch ||
    !new RegExp(`<\\/${rootMatch[1]}\\s*>\\s*$`).test(trimmedXml)
  ) {
    throw new Error("JUnit report is not a valid testsuite document.");
  }

  const validKey = zephyrKeyPattern(projectKey);
  const eligibleMappings = mappings.filter((mapping) => {
    return (
      mapping.automationStatus.toLowerCase() === "automated" &&
      validKey.test(mapping.zephyrTestCaseKey)
    );
  });
  let testCaseCount = 0;
  const testCaseCountInSource = (xml.match(/<testcase\b/g) ?? []).length;
  const testCases = [];
  const mappedXml = xml.replace(
    /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g,
    (testCase, attributes, body = "") => {
      testCaseCount += 1;
      const nameAttribute = /\bname\s*=\s*(["'])([\s\S]*?)\1/.exec(attributes);
      if (!nameAttribute) {
        throw new Error(`JUnit testcase ${testCaseCount} has no name attribute.`);
      }

      const testName = decodeXmlAttribute(nameAttribute[2]);
      const titleParts = testName.split(/\s+›\s+/).map((part) => part.trim());
      const matches = eligibleMappings.filter((mapping) =>
        rowIdentifiers(mapping).some((identifier) => titleParts.includes(identifier)),
      );
      if (matches.length !== 1) {
        const reason = matches.length === 0 ? "no confirmed mapping" : "multiple mappings";
        throw new Error(`JUnit testcase "${testName}" has ${reason}.`);
      }

      const zephyrKey = matches[0].zephyrTestCaseKey;
      const existingKey = /\b([A-Z][A-Z0-9_]*-T\d+)\b/.exec(testName)?.[1];
      if (existingKey && existingKey !== zephyrKey) {
        throw new Error(
          `JUnit testcase "${testName}" contains ${existingKey}, but its mapping is ${zephyrKey}.`,
        );
      }
      const mappedName = existingKey ? testName : `${zephyrKey} ${testName}`;
      const escapedName = escapeXmlAttribute(mappedName);
      const mappedAttributes = attributes.replace(
        nameAttribute[0],
        `name="${escapedName}"`,
      );
      const selfClosing = testCase.endsWith("/>");
      const status = /<(?:failure|error)\b/.test(body)
        ? "failed"
        : /<skipped\b/.test(body)
          ? "skipped"
          : "passed";
      testCases.push({
        zephyrTestCaseKey: zephyrKey,
        scenario: testName,
        status,
      });
      const openingTag = `<testcase${mappedAttributes}`;
      return selfClosing
        ? `${openingTag}/>`
        : `${openingTag}>${body}</testcase>`;
    },
  );

  if (testCaseCount === 0) {
    throw new Error("JUnit report contains no testcase elements.");
  }
  if (testCaseCount !== testCaseCountInSource) {
    throw new Error("JUnit report contains malformed testcase elements.");
  }
  return { mappedXml, testCases };
}

export function mapJUnitXml(xml, mappings, projectKey) {
  return mapJUnitXmlWithSummary(xml, mappings, projectKey).mappedXml;
}

function cellText(cell) {
  const value = cell?.text ?? cell?.value;
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
}

export async function readZephyrMappings(workbookPath, projectKey) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(workbookPath);
  const sheet = workbook.getWorksheet("Automation Mapping");
  if (!sheet) {
    throw new Error('The workbook has no "Automation Mapping" worksheet.');
  }

  const columns = new Map();
  sheet.getRow(1).eachCell((cell, columnNumber) => {
    columns.set(cellText(cell), columnNumber);
  });
  const requiredHeaders = [
    "Test Name",
    "Playwright Test ID",
    "Automation Status",
    "Zephyr Test Case Key",
  ];
  const missingHeaders = requiredHeaders.filter((header) => !columns.has(header));
  if (missingHeaders.length > 0) {
    throw new Error(
      `Add the following header(s) to the Automation Mapping worksheet and populate them only with confirmed mappings: ${missingHeaders.join(", ")}.`,
    );
  }

  const mappings = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    mappings.push({
      testName: cellText(row.getCell(columns.get("Test Name"))),
      playwrightTestId: cellText(row.getCell(columns.get("Playwright Test ID"))),
      automationStatus: cellText(row.getCell(columns.get("Automation Status"))),
      zephyrTestCaseKey: cellText(row.getCell(columns.get("Zephyr Test Case Key"))),
    });
  });

  const hasConfirmedMapping = mappings.some((mapping) =>
    mapping.automationStatus.toLowerCase() === "automated" &&
    zephyrKeyPattern(projectKey).test(mapping.zephyrTestCaseKey),
  );
  if (!hasConfirmedMapping) {
    throw new Error(
      `No Automated mappings with a ${projectKey}-T<number> Zephyr key were found in the workbook.`,
    );
  }
  return mappings;
}

function getRequiredEnvironment(name, environment = process.env) {
  const value = environment[name]?.trim();
  if (!value) {
    throw new Error(`Required environment variable ${name} is missing.`);
  }
  return value;
}

function getDryRunMode(environment) {
  const value = environment.ZEPHYR_DRY_RUN?.trim().toLowerCase();
  if (value !== "true" && value !== "false") {
    throw new Error(
      "ZEPHYR_DRY_RUN must be explicitly set to true or false; publishing is blocked.",
    );
  }
  return value === "true";
}

function getWpbT315Executions(mappings, testCases) {
  const confirmedMappings = mappings.filter(
    (mapping) =>
      mapping.zephyrTestCaseKey === "WPB-T315" &&
      mapping.automationStatus.toLowerCase() === "automated",
  );
  if (confirmedMappings.length !== 1) {
    throw new Error(
      "Dry run requires exactly one Automated workbook mapping for WPB-T315.",
    );
  }

  const executions = testCases.filter(
    (testCase) => testCase.zephyrTestCaseKey === "WPB-T315",
  );
  if (executions.length === 0) {
    throw new Error("JUnit report contains no execution mapped to WPB-T315.");
  }
  return executions;
}

function summarizeTestCases(testCases) {
  return {
    total: testCases.length,
    passed: testCases.filter((testCase) => testCase.status === "passed").length,
    failed: testCases.filter((testCase) => testCase.status === "failed").length,
    skipped: testCases.filter((testCase) => testCase.status === "skipped").length,
  };
}

function getDryRunReportPath(directory, date = new Date()) {
  const timestamp = date.toISOString().replace(/[:.]/g, "-");
  return path.join(
    directory,
    `publish-dry-run-${timestamp}-${randomUUID()}.json`,
  );
}

export function getImportUrl(baseUrl, projectKey) {
  let parsedUrl;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error("ZEPHYR_BASE_URL must be a valid HTTP(S) URL.");
  }
  if (
    !["http:", "https:"].includes(parsedUrl.protocol) ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error("ZEPHYR_BASE_URL must be an HTTP(S) API base URL without credentials or query parameters.");
  }
  parsedUrl.pathname = `${parsedUrl.pathname.replace(/\/+$/, "")}${IMPORT_PATH}`;
  parsedUrl.searchParams.set("projectKey", projectKey);
  parsedUrl.searchParams.set("autoCreateTestCases", "false");
  return parsedUrl.toString();
}

export function createZephyrFormData(xml, cycleName) {
  const form = new FormData();
  form.append(
    "file",
    new Blob([xml], { type: "application/xml" }),
    "zephyr-results.xml",
  );
  form.append(
    "testCycle",
    new Blob([JSON.stringify({ name: cycleName })], { type: "application/json" }),
    "testCycle.json",
  );
  return form;
}

export function rejectExistingCycleKey(cycleKey) {
  if (cycleKey?.trim()) {
    throw new Error(
      "ZEPHYR_TEST_CYCLE_KEY cannot select an existing cycle through the JUnit endpoint. Use ZEPHYR_TEST_CYCLE_NAME to name the newly created cycle.",
    );
  }
}

export async function publishZephyrResults({
  environment = process.env,
  junitReportPath = JUNIT_REPORT_PATH,
  workbookPath = WORKBOOK_PATH,
  dryRunReportDirectory = DRY_RUN_REPORT_DIRECTORY,
  fetchImpl = globalThis.fetch,
  writeOutput = (message) => process.stdout.write(message),
  now = () => new Date(),
} = {}) {
  const dryRun = getDryRunMode(environment);
  const report = await readFile(junitReportPath, "utf8").catch((error) => {
    if (error.code === "ENOENT") {
      throw new Error(`JUnit report is missing: ${junitReportPath}. Run Playwright tests first.`);
    }
    throw error;
  });
  const token = dryRun ? null : getRequiredEnvironment("ZEPHYR_API_TOKEN", environment);
  const projectKey = getRequiredEnvironment("ZEPHYR_PROJECT_KEY", environment);

  if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) {
    throw new Error("ZEPHYR_PROJECT_KEY must be an uppercase Jira project key.");
  }
  rejectExistingCycleKey(environment.ZEPHYR_TEST_CYCLE_KEY);
  const cycleName = getRequiredEnvironment("ZEPHYR_TEST_CYCLE_NAME", environment);

  const mappings = await readZephyrMappings(workbookPath, projectKey);
  const { mappedXml, testCases } = mapJUnitXmlWithSummary(report, mappings, projectKey);

  if (dryRun) {
    const wpbT315Executions = getWpbT315Executions(mappings, testCases);
    const summary = summarizeTestCases(testCases);
    const generatedAt = now().toISOString();
    const dryRunReport = {
      generatedAt,
      mode: "dry-run",
      projectKey,
      testCycleName: cycleName,
      zephyrTestCaseKey: "WPB-T315",
      publishingGranularity: "TEST_CASE_LEVEL",
      testStepResultsPublished: false,
      stepLevelPublishingStatus: "NOT_IMPLEMENTED",
      publishingNote: "JUnit testcase-level results are mapped to Zephyr executions. Individual Zephyr test-step results are not published.",
      executionSummary: {
        ...summary,
        wpbT315Executions: wpbT315Executions.length,
      },
      executions: testCases,
    };
    await mkdir(dryRunReportDirectory, { recursive: true });
    const dryRunReportPath = getDryRunReportPath(
      dryRunReportDirectory,
      new Date(generatedAt),
    );
    await writeFile(
      dryRunReportPath,
      `${JSON.stringify(dryRunReport, null, 2)}\n`,
      "utf8",
    );
    writeOutput(
      [
        "Zephyr dry run completed; no network requests were sent.",
        `Project: ${projectKey}`,
        `Test cycle: ${cycleName}`,
        "Test case: WPB-T315",
        `Executions: total ${summary.total}, passed ${summary.passed}, failed ${summary.failed}, skipped ${summary.skipped}; WPB-T315 executions ${wpbT315Executions.length}.`,
        `Local report: ${dryRunReportPath}`,
        "",
      ].join("\n"),
    );
    return { mode: "dry-run", reportPath: dryRunReportPath, summary };
  }

  const baseUrl = environment.ZEPHYR_BASE_URL?.trim() || DEFAULT_BASE_URL;
  const form = createZephyrFormData(mappedXml, cycleName);
  let response;
  try {
    response = await fetchImpl(getImportUrl(baseUrl, projectKey), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  } catch {
    throw new Error("Zephyr Scale JUnit import request failed before receiving a response.");
  }
  if (!response.ok) {
    throw new Error(
      `Zephyr Scale JUnit import failed with HTTP ${response.status} ${response.statusText}. The response body was withheld; verify the API token, project, cycle, and mappings.`,
    );
  }
  writeOutput(
    `Zephyr Scale accepted the JUnit report for ${projectKey}; the import created a test cycle named "${cycleName}".\n`,
  );
}

async function main() {
  const envFile = process.env.DOTENV_CONFIG_PATH?.trim()
    ? path.resolve(process.cwd(), process.env.DOTENV_CONFIG_PATH)
    : path.resolve(process.cwd(), ".env");
  loadDotenv({ path: envFile });
  await publishZephyrResults();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`Zephyr Scale publishing failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
