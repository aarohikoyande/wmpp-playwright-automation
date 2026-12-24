import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DEFAULT_BASE_URL = "https://api.zephyrscale.smartbear.com/v2";
const PAGE_SIZE = 1000;
const CLASSIFICATIONS = ["FULL", "PARTIAL", "NOT AUTOMATED", "UNMAPPED"];
const MEMBERSHIP_LIMITATION =
  "The executions endpoint only returns test cases with execution records. It cannot identify cases assigned to the cycle that have never been executed, so complete cycle membership and the number of unexecuted cases are unknown.";

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCycleArgument(args) {
  let cycleIdentifier;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument.startsWith("--cycle=")) {
      if (cycleIdentifier !== undefined) {
        throw new Error("Specify --cycle only once.");
      }
      cycleIdentifier = argument.slice("--cycle=".length).trim();
    } else if (argument === "--cycle") {
      if (cycleIdentifier !== undefined) {
        throw new Error("Specify --cycle only once.");
      }
      const value = args[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("Provide a cycle ID or key after --cycle.");
      }
      cycleIdentifier = value.trim();
      index += 1;
    } else {
      throw new Error(`Unsupported argument "${argument}".`);
    }
  }
  if (!cycleIdentifier) {
    throw new Error("A Zephyr cycle ID or key is required with --cycle.");
  }
  return cycleIdentifier;
}

function validateCycleIdentifier(cycleIdentifier, projectKey) {
  if (/^\d+$/.test(cycleIdentifier)) {
    return;
  }
  const escapedProjectKey = projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`^${escapedProjectKey}-R\\d+$`).test(cycleIdentifier)) {
    throw new Error("Cycle key must belong to ZEPHYR_PROJECT_KEY and use the PROJECT-R<number> format.");
  }
}

function validateBaseUrl(baseUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error("ZEPHYR_BASE_URL must be a valid HTTP(S) URL.");
  }
  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error("ZEPHYR_BASE_URL must be an HTTPS API base URL without credentials or query parameters.");
  }
  return parsedUrl;
}

function createEndpoint(baseUrl, endpoint, query = {}) {
  const url = validateBaseUrl(baseUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${endpoint}`;
  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, String(value));
  }
  return url;
}

async function requestJson(fetchImpl, url, token) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new Error("Zephyr Scale read request failed before receiving a response.");
  }
  if (!response.ok) {
    throw new Error(`Zephyr Scale read request failed with HTTP ${response.status}.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error("Zephyr Scale returned an invalid JSON response.");
  }
}

async function getCycle({ fetchImpl, baseUrl, token, cycleIdentifier, projectKey }) {
  const cycle = await requestJson(
    fetchImpl,
    createEndpoint(
      baseUrl,
      `/testcycles/${encodeURIComponent(cycleIdentifier)}`,
    ),
    token,
  );
  const cycleKey = typeof cycle?.key === "string" ? cycle.key.trim() : "";
  if (!cycleKey || !isRecord(cycle?.project)) {
    throw new Error("Zephyr cycle response is missing its cycle key or project link.");
  }
  const cycleProjectKey = cycleKey.match(/^(.+)-R\d+$/)?.[1];
  if (cycleProjectKey !== projectKey) {
    throw new Error("The supplied Zephyr cycle belongs to a different project.");
  }
  if (
    typeof cycle.project.key === "string" &&
    cycle.project.key.trim() !== projectKey
  ) {
    throw new Error("The supplied Zephyr cycle belongs to a different project.");
  }
  const identifierMatches = /^\d+$/.test(cycleIdentifier)
    ? String(cycle.id) === cycleIdentifier
    : cycleKey === cycleIdentifier;
  if (!identifierMatches) {
    throw new Error("Zephyr returned a different cycle than the one requested.");
  }
  if (!new RegExp(`^${projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-R\\d+$`).test(cycleKey)) {
    throw new Error("Zephyr returned a cycle key that does not match ZEPHYR_PROJECT_KEY.");
  }
  return {
    id: cycle.id ?? null,
    key: cycleKey,
    name: typeof cycle.name === "string" ? cycle.name : "",
    projectKey: cycleProjectKey,
  };
}

function validateExecutionPage(page, expectedStartAt, expectedTotal) {
  if (
    !isRecord(page) ||
    !Array.isArray(page.values) ||
    !Number.isInteger(page.startAt) ||
    !Number.isInteger(page.maxResults) ||
    page.maxResults < 1 ||
    page.maxResults > PAGE_SIZE ||
    (page.total !== undefined &&
      (!Number.isInteger(page.total) || page.total < 0)) ||
    (page.isLast !== undefined && typeof page.isLast !== "boolean") ||
    (page.next !== undefined &&
      page.next !== null &&
      typeof page.next !== "string")
  ) {
    throw new Error("Zephyr returned an invalid paginated execution response.");
  }
  if (page.startAt !== expectedStartAt) {
    throw new Error("Zephyr execution pagination returned an unexpected startAt value.");
  }
  if (
    expectedTotal !== null &&
    page.total !== undefined &&
    page.total !== expectedTotal
  ) {
    throw new Error("Zephyr execution total changed during pagination; cycle membership cannot be verified.");
  }
  return page;
}

export async function listCycleExecutions({
  fetchImpl = fetch,
  baseUrl,
  token,
  projectKey,
  cycleKey,
}) {
  const executions = [];
  let startAt = 0;
  let maxResults = PAGE_SIZE;
  let expectedTotal = null;
  let pageCount = 0;

  while (true) {
    pageCount += 1;
    if (pageCount > 10000) {
      throw new Error("Zephyr execution pagination exceeded the safety limit.");
    }
    const page = validateExecutionPage(
      await requestJson(
        fetchImpl,
        createEndpoint(baseUrl, "/testexecutions", {
          projectKey,
          testCycle: cycleKey,
          maxResults,
          startAt,
        }),
        token,
      ),
      startAt,
      expectedTotal,
    );
    if (expectedTotal === null && page.total !== undefined) {
      expectedTotal = page.total;
    }
    executions.push(...page.values);

    const hasNextPage = typeof page.next === "string";
    const totalReached =
      expectedTotal !== null && executions.length === expectedTotal;
    if (
      (page.isLast === true && hasNextPage) ||
      (page.isLast === false && page.next === null) ||
      (totalReached && (page.isLast === false || hasNextPage))
    ) {
      throw new Error("Zephyr returned conflicting execution pagination metadata.");
    }
    if (page.isLast === true || page.next === null || totalReached) {
      if (expectedTotal !== null && executions.length !== expectedTotal) {
        throw new Error("Zephyr marked execution pagination complete before all reported records were retrieved.");
      }
      return {
        executions,
        total: expectedTotal ?? executions.length,
        pageCount,
      };
    }
    if (
      page.values.length === 0 ||
      page.values.length !== page.maxResults ||
      (expectedTotal !== null && executions.length >= expectedTotal)
    ) {
      throw new Error("Zephyr execution pagination stopped before all reported records were retrieved.");
    }
    if (page.isLast === undefined && !hasNextPage && expectedTotal === null && page.values.length < page.maxResults) {
      throw new Error("Zephyr execution pagination did not indicate whether more records exist.");
    }
    if (expectedTotal !== null && executions.length > expectedTotal) {
      throw new Error("Zephyr execution pagination returned inconsistent page metadata.");
    }

    startAt += page.values.length;
    maxResults = page.maxResults;
  }
}

function extractCaseKeyFromSelf(selfLink, projectKey, baseUrl) {
  if (selfLink === undefined || selfLink === null || selfLink === "") {
    return { key: "", invalid: false };
  }
  if (typeof selfLink !== "string") {
    return { key: "", invalid: true };
  }

  let base;
  let self;
  try {
    base = validateBaseUrl(baseUrl);
    self = new URL(selfLink);
  } catch {
    return { key: "", invalid: true };
  }
  if (
    self.origin !== base.origin ||
    self.username ||
    self.password ||
    self.search ||
    self.hash
  ) {
    return { key: "", invalid: true };
  }

  const apiPath = base.pathname.replace(/\/+$/, "");
  const testcasePrefix = `${apiPath}/testcases/`;
  if (!self.pathname.startsWith(testcasePrefix)) {
    return { key: "", invalid: true };
  }
  const match = /^([^/]+)\/versions\/\d+$/.exec(
    self.pathname.slice(testcasePrefix.length),
  );
  if (!match) {
    return { key: "", invalid: true };
  }

  let key;
  try {
    key = decodeURIComponent(match[1]);
  } catch {
    return { key: "", invalid: true };
  }
  const escapedProjectKey = projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`^${escapedProjectKey}-T\\d+$`).test(key)) {
    return { key: "", invalid: true };
  }
  return { key, invalid: false };
}

function extractCaseKeys(executions, projectKey, baseUrl) {
  const keyPattern = new RegExp(
    `^${projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-T\\d+$`,
  );
  const counts = new Map();
  const executionSummaries = new Map();
  let executionsMissingCaseKey = 0;
  let executionsWithInvalidCaseKey = 0;

  for (const execution of executions) {
    const directKey = typeof execution?.testCase?.key === "string"
      ? execution.testCase.key.trim()
      : "";
    const selfKey = directKey
      ? { key: "", invalid: false }
      : extractCaseKeyFromSelf(
        execution?.testCase?.self,
        projectKey,
        baseUrl,
      );
    const key = directKey || selfKey.key;
    if (!key) {
      if (selfKey.invalid) {
        executionsWithInvalidCaseKey += 1;
      } else {
        executionsMissingCaseKey += 1;
      }
    } else if (!keyPattern.test(key)) {
      executionsWithInvalidCaseKey += 1;
    } else {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const summaries = executionSummaries.get(key) ?? [];
      summaries.push({
        key: typeof execution.key === "string" ? execution.key : null,
        id: Number.isSafeInteger(execution.id) ? execution.id : null,
        status: typeof execution.testExecutionStatus?.name === "string"
          ? execution.testExecutionStatus.name
          : null,
      });
      executionSummaries.set(key, summaries);
    }
  }

  return {
    caseKeys: [...counts.keys()].sort(),
    duplicateCaseKeys: [...counts.entries()]
      .filter(([, count]) => count > 1)
      .map(([key, count]) => ({ key, executionRecordCount: count })),
    executionsMissingCaseKey,
    executionsWithInvalidCaseKey,
    executionSummaries,
  };
}

function classifyCaseKeys(caseKeys, manifest, projectKey) {
  if (!isRecord(manifest) || manifest.projectKey !== projectKey || !Array.isArray(manifest.entries)) {
    throw new Error("The Zephyr mapping manifest does not match ZEPHYR_PROJECT_KEY or has invalid entries.");
  }

  const entriesByKey = new Map();
  for (const entry of manifest.entries) {
    if (typeof entry?.zephyrKey !== "string") {
      continue;
    }
    const entries = entriesByKey.get(entry.zephyrKey) ?? [];
    entries.push(entry);
    entriesByKey.set(entry.zephyrKey, entries);
  }

  const cases = caseKeys.map((key) => {
    const entries = entriesByKey.get(key) ?? [];
    if (entries.length !== 1) {
      return {
        testCaseKey: key,
        classification: "UNMAPPED",
        reason: entries.length === 0 ? "No manifest entry exists." : "Manifest contains duplicate entries for this key.",
      };
    }

    const entry = entries[0];
    const classification = String(entry.coverageClassification ?? "").trim().toUpperCase();
    if (!CLASSIFICATIONS.slice(0, 3).includes(classification)) {
      return {
        testCaseKey: key,
        classification: "UNMAPPED",
        reason: "Manifest entry has no supported coverage classification.",
      };
    }
    return {
      testCaseKey: key,
      classification,
      internalScenarioId: entry.internalScenarioId ?? null,
    };
  });

  const classificationCounts = Object.fromEntries(
    CLASSIFICATIONS.map((classification) => [
      classification,
      cases.filter((testCase) => testCase.classification === classification).length,
    ]),
  );
  return { cases, classificationCounts };
}

export async function inspectCycle({
  cycleIdentifier,
  baseUrl = DEFAULT_BASE_URL,
  token,
  projectKey,
  manifest,
  fetchImpl = fetch,
}) {
  if (!token?.trim()) {
    throw new Error("Required environment variable ZEPHYR_API_TOKEN is missing.");
  }
  if (!projectKey?.trim()) {
    throw new Error("Required environment variable ZEPHYR_PROJECT_KEY is missing.");
  }
  if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey.trim())) {
    throw new Error("ZEPHYR_PROJECT_KEY must be an uppercase Jira project key.");
  }
  if (!cycleIdentifier?.trim()) {
    throw new Error("A Zephyr cycle ID or key is required.");
  }
  validateCycleIdentifier(cycleIdentifier.trim(), projectKey.trim());
  validateBaseUrl(baseUrl);
  if (manifest?.projectKey !== projectKey) {
    throw new Error("The Zephyr mapping manifest does not match ZEPHYR_PROJECT_KEY.");
  }

  const cycle = await getCycle({
    fetchImpl,
    baseUrl,
    token,
    cycleIdentifier: cycleIdentifier.trim(),
    projectKey,
  });
  const executionPage = await listCycleExecutions({
    fetchImpl,
    baseUrl,
    token,
    projectKey,
    cycleKey: cycle.key,
  });
  const extracted = extractCaseKeys(
    executionPage.executions,
    projectKey,
    baseUrl,
  );
  const classified = classifyCaseKeys(extracted.caseKeys, manifest, projectKey);
  const hasUnkeyedExecutions =
    extracted.executionsMissingCaseKey > 0 ||
    extracted.executionsWithInvalidCaseKey > 0;

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    inspectionStatus: "complete",
    cycle,
    membership: {
      status: "incomplete",
      complete: false,
      source: "execution records",
      executionRecordRetrievalComplete: true,
      executionRecordCount: executionPage.total,
      executionPagesRetrieved: executionPage.pageCount,
      distinctExecutionBackedCaseKeyCount: extracted.caseKeys.length,
      duplicateCaseKeys: extracted.duplicateCaseKeys,
      executionsMissingCaseKey: extracted.executionsMissingCaseKey,
      executionsWithInvalidCaseKey: extracted.executionsWithInvalidCaseKey,
      testCasesWithoutExecutionRecords: null,
      limitation: MEMBERSHIP_LIMITATION,
      warning: hasUnkeyedExecutions
        ? "Some execution records did not contain a valid test-case key; the observed key set is incomplete."
        : "Only test cases with execution records are observable; unexecuted cycle members cannot be listed.",
    },
    summary: {
      observedTestCaseKeys: extracted.caseKeys.length,
      ...classified.classificationCounts,
    },
    cases: classified.cases.map((testCase) => ({
      ...testCase,
      executions: extracted.executionSummaries.get(testCase.testCaseKey) ?? [],
    })),
  };
}

function reportFilePath(cycleIdentifier) {
  const safeIdentifier = cycleIdentifier.replace(/[^A-Za-z0-9_-]/g, "_") || "unknown";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(
    REPO_ROOT,
    "reports",
    "zephyr",
    `cycle-inspection-${safeIdentifier}-${timestamp}.json`,
  );
}

async function writeReport(report, outputPath) {
  await mkdir(path.dirname(outputPath), { recursive: true });
  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(report, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
  await rename(temporaryPath, outputPath);
}

function readRequiredEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Required environment variable ${name} is missing.`);
  }
  return value;
}

export async function main(args = process.argv.slice(2)) {
  const cycleIdentifier = readCycleArgument(args);
  const outputPath = reportFilePath(cycleIdentifier);
  loadDotenv({
    path: path.join(REPO_ROOT, ".env"),
    quiet: true,
  });

  try {
    const token = readRequiredEnvironment("ZEPHYR_API_TOKEN");
    const projectKey = readRequiredEnvironment("ZEPHYR_PROJECT_KEY");
    if (process.env.ZEPHYR_DRY_RUN?.trim().toLowerCase() !== "true") {
      throw new Error("ZEPHYR_DRY_RUN must be true; cycle inspection is blocked.");
    }
    const manifestPath = path.join(
      REPO_ROOT,
      "test-data",
      "wmpp",
      "zephyr-playwright-mapping.json",
    );
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const report = await inspectCycle({
      cycleIdentifier,
      baseUrl: process.env.ZEPHYR_BASE_URL?.trim() || DEFAULT_BASE_URL,
      token,
      projectKey,
      manifest,
    });
    await writeReport(report, outputPath);
    process.stdout.write(
      `Zephyr cycle ${report.cycle.key}: ${report.summary.observedTestCaseKeys} execution-backed case keys; ` +
      `${report.summary.FULL} FULL, ${report.summary.PARTIAL} PARTIAL, ` +
      `${report.summary["NOT AUTOMATED"]} NOT AUTOMATED, ${report.summary.UNMAPPED} UNMAPPED.\n` +
      "Complete cycle membership is unknown because cases without execution records are not returned by the executions endpoint.\n" +
      `Inspection report: ${path.relative(REPO_ROOT, outputPath).replace(/\\/g, "/")}\n`,
    );
  } catch (error) {
    const report = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      inspectionStatus: "failed",
      cycleIdentifier,
      error: error instanceof Error ? error.message : "Zephyr cycle inspection failed.",
      membership: {
        status: "unknown",
        complete: false,
        testCasesWithoutExecutionRecords: null,
        limitation: MEMBERSHIP_LIMITATION,
      },
    };
    await writeReport(report, outputPath);
    process.stderr.write(
      `Zephyr cycle inspection failed: ${report.error}\n` +
      `Inspection report: ${path.relative(REPO_ROOT, outputPath).replace(/\\/g, "/")}\n`,
    );
    process.exitCode = 1;
  }
}

