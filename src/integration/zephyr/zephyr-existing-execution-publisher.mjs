import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateExecutionTargets } from "./zephyr-execution-targets.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DEFAULT_BASE_URL = "https://api.zephyrscale.smartbear.com/v2";
const DEFAULT_MAPPING_PATH = path.join(
  REPO_ROOT,
  "test-data",
  "wmpp",
  "zephyr-playwright-mapping.json",
);
const DEFAULT_JUNIT_REPORT_PATH = path.join(
  REPO_ROOT,
  "test-results",
  "zephyr-results.xml",
);
const DEFAULT_REPORT_DIRECTORY = path.join(REPO_ROOT, "reports", "zephyr");
const MAX_JUNIT_AGE_MS = 60 * 60 * 1000;
const MAX_TIMESTAMP_SKEW_MS = 2 * 60 * 1000;

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredValue(value, name) {
  const result = value?.trim();
  if (!result) {
    throw new Error(`Required target ${name} is missing.`);
  }
  return result;
}

function validateTarget(target) {
  const projectKey = requiredValue(target?.projectKey, "ZEPHYR_PROJECT_KEY");
  const cycleKey = requiredValue(target?.cycleKey, "ZEPHYR_TEST_CYCLE_KEY");
  const testCaseKey = requiredValue(target?.testCaseKey, "ZEPHYR_TEST_CASE_KEY");
  const projectPattern = /^[A-Z][A-Z0-9_]+$/;
  const escapedProjectKey = projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  if (!projectPattern.test(projectKey)) {
    throw new Error("ZEPHYR_PROJECT_KEY must be an uppercase Jira project key.");
  }
  if (!new RegExp(`^${escapedProjectKey}-R\\d+$`).test(cycleKey)) {
    throw new Error("ZEPHYR_TEST_CYCLE_KEY must belong to ZEPHYR_PROJECT_KEY.");
  }
  if (!new RegExp(`^${escapedProjectKey}-T\\d+$`).test(testCaseKey)) {
    throw new Error("ZEPHYR_TEST_CASE_KEY must belong to ZEPHYR_PROJECT_KEY.");
  }
  return { projectKey, cycleKey, testCaseKey };
}

function isDryRun(environment) {
  const value = environment.ZEPHYR_DRY_RUN?.trim().toLowerCase();
  if (value === undefined || value === "") {
    return true;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  throw new Error("ZEPHYR_DRY_RUN must be true or false.");
}

function safeBaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("ZEPHYR_BASE_URL must be a valid HTTP(S) URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "ZEPHYR_BASE_URL must be an HTTP(S) API base URL without credentials or query parameters.",
    );
  }
  return url;
}

function endpoint(baseUrl, resource, query = {}) {
  const url = safeBaseUrl(baseUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${resource}`;
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function getJson(fetchImpl, url, token) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
  } catch {
    throw new Error("Zephyr read request failed before receiving a response.");
  }
  if (!response.ok) {
    throw new Error(`Zephyr read request failed with HTTP ${response.status}.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error("Zephyr returned an invalid JSON response.");
  }
}

function xmlDecode(value) {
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

function xmlAttributes(source) {
  const attributes = {};
  for (const match of source.matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)) {
    attributes[match[1]] = xmlDecode(match[3]);
  }
  return attributes;
}

function junitTestcasesWithSuiteTimestamps(xml) {
  const suiteStack = [];
  const testcases = [];
  const events = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?testsuite\b[^>]*>|<testcase\b[^>]*>/g;
  for (const match of xml.matchAll(events)) {
    const tag = match[0];
    if (tag.startsWith("<!--") || tag.startsWith("<![CDATA[")) {
      continue;
    }
    if (/^<\/testsuite\b/.test(tag)) {
      if (!suiteStack.length) {
        throw new Error("JUnit report has an unmatched testsuite closing tag.");
      }
      suiteStack.pop();
      continue;
    }
    if (/^<testsuite\b/.test(tag)) {
      const timestampText = xmlAttributes(tag.slice("<testsuite".length, -1)).timestamp;
      const suite = {
        hasTimestamp: timestampText !== undefined,
        timestamp: timestampText === undefined ? null : Date.parse(timestampText),
      };
      suiteStack.push(suite);
      if (/\/\s*>$/.test(tag)) {
        suiteStack.pop();
      }
      continue;
    }

    const attributes = xmlAttributes(tag.slice("<testcase".length, -1));
    const selfClosing = /\/\s*>$/.test(tag);
    const bodyStart = match.index + tag.length;
    const bodyEnd = selfClosing ? bodyStart : xml.indexOf("</testcase>", bodyStart);
    if (bodyEnd < 0) {
      throw new Error("JUnit report contains an unterminated testcase element.");
    }
    const owningSuite = [...suiteStack].reverse().find((suite) => suite.hasTimestamp);
    testcases.push({
      attributes,
      body: selfClosing ? "" : xml.slice(bodyStart, bodyEnd),
      suiteTimestamp: owningSuite?.timestamp ?? null,
    });
  }
  return testcases;
}

function normalizeSpecPath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(/^tests\//i, "")
    .toLowerCase();
}

function classMatchesSpec(classname, spec) {
  const classPath = normalizeSpecPath(classname);
  const specPath = normalizeSpecPath(spec);
  return Boolean(
    classPath &&
      specPath &&
      (classPath === specPath ||
        classPath.endsWith(`/${specPath}`)),
  );
}

async function readMapping(target, environment, manifestPathOverride) {
  const configuredPath =
    manifestPathOverride ??
    environment.ZEPHYR_PLAYWRIGHT_MAPPING_PATH?.trim() ??
    DEFAULT_MAPPING_PATH;
  const manifestPath = path.resolve(REPO_ROOT, configuredPath);
  if (!manifestPath.startsWith(`${REPO_ROOT}${path.sep}`)) {
    throw new Error("The mapping manifest must be inside the project.");
  }

  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`Zephyr mapping manifest is missing: ${path.basename(manifestPath)}.`);
    }
    throw error;
  }
  if (!isRecord(manifest) || manifest.projectKey !== target.projectKey || !Array.isArray(manifest.entries)) {
    throw new Error("The Zephyr mapping manifest does not match the selected project.");
  }

  const matches = manifest.entries.filter(
    (entry) => entry?.zephyrKey === target.testCaseKey,
  );
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly one mapping for ${target.testCaseKey}; found ${matches.length}.`,
    );
  }
  const [entry] = matches;
  if (String(entry.coverageClassification ?? "").trim().toUpperCase() !== "FULL") {
    throw new Error(
      `${target.testCaseKey} is not fully automated; only FULL mappings can be updated.`,
    );
  }
  if (
    !entry.executionMapping ||
    typeof entry.executionMapping.spec !== "string" ||
    typeof entry.executionMapping.testTitle !== "string" ||
    !entry.executionMapping.spec.trim() ||
    !entry.executionMapping.testTitle.trim()
  ) {
    throw new Error(`${target.testCaseKey} has no complete Playwright execution mapping.`);
  }
  const explicitExecution = validateExecutionTargets(
    entry.executionMapping,
    target.projectKey,
  ).find((item) => item.cycleKey === target.cycleKey) ?? null;

  const fingerprint = `${normalizeSpecPath(entry.executionMapping.spec)}::${entry.executionMapping.testTitle.trim().toLowerCase()}`;
  const reusedMappings = manifest.entries.filter((candidate) =>
    candidate?.executionMapping &&
    `${normalizeSpecPath(candidate.executionMapping.spec)}::${String(candidate.executionMapping.testTitle ?? "").trim().toLowerCase()}` === fingerprint,
  );
  if (reusedMappings.length > 1) {
    const sharedGroup = entry.executionMapping.multiCaseGroup;
    const sharedRationale = entry.executionMapping.sharedCoverageRationale;
    const justified = sharedGroup &&
      sharedRationale &&
      reusedMappings.every((candidate) =>
        candidate.coverageClassification === "FULL" &&
        candidate.executionMapping.multiCaseGroup === sharedGroup &&
        candidate.executionMapping.sharedCoverageRationale === sharedRationale,
      );
    if (!justified) {
      throw new Error(
        "The mapped Playwright test is assigned to multiple cases without a shared-coverage justification.",
      );
    }
  }

  const absoluteSpec = path.resolve(REPO_ROOT, entry.executionMapping.spec);
  if (!absoluteSpec.startsWith(`${REPO_ROOT}${path.sep}`)) {
    throw new Error(`Mapped Playwright spec for ${target.testCaseKey} is outside the project.`);
  }
  let specSource;
  try {
    specSource = await readFile(absoluteSpec, "utf8");
  } catch {
    throw new Error(`Mapped Playwright spec is missing for ${target.testCaseKey}.`);
  }
  if (!specSource.includes(entry.executionMapping.testTitle)) {
    throw new Error(`Mapped Playwright title is missing from the spec for ${target.testCaseKey}.`);
  }
  return {
    projectKey: target.projectKey,
    testCaseKey: target.testCaseKey,
    classification: "FULL",
    spec: entry.executionMapping.spec,
    testTitle: entry.executionMapping.testTitle,
    internalScenarioId: entry.internalScenarioId ?? null,
    explicitExecution,
  };
}

function parseJUnit(xml, mapping, target, reportPath, modifiedAt, now) {
  const trimmedXml = xml.trim();
  const rootMatch = trimmedXml.match(/^(?:<\?xml\b[\s\S]*?\?>\s*)?<(testsuites|testsuite)\b/);
  if (
    !rootMatch ||
    !new RegExp(`<\\/${rootMatch[1]}\\s*>\\s*$`).test(trimmedXml)
  ) {
    throw new Error("JUnit report is not a valid testsuite document.");
  }

  const testcaseCountInSource = (xml.match(/<testcase\b/g) ?? []).length;
  const testcases = junitTestcasesWithSuiteTimestamps(xml);
  if (testcases.length !== testcaseCountInSource) {
    throw new Error("JUnit report contains malformed testcase elements.");
  }

  const mappedResults = [];
  for (const { attributes, body, suiteTimestamp } of testcases) {
    const name = attributes.name ?? "";
    const title = name.split(/\s+›\s+/).at(-1)?.trim();
    if (title !== mapping.testTitle || !classMatchesSpec(attributes.classname, mapping.spec)) {
      continue;
    }
    const embeddedKeys = [...name.matchAll(/\b([A-Z][A-Z0-9_]*-T\d+)\b/g)]
      .map(([, key]) => key);
    if (embeddedKeys.some((key) => key !== target.testCaseKey)) {
      throw new Error(
        `JUnit testcase contains a Zephyr key other than ${target.testCaseKey}.`,
      );
    }
    const status = /<(?:failure|error)\b/.test(body)
      ? "Fail"
      : /<skipped\b/.test(body)
        ? "Skipped"
        : "Pass";
    mappedResults.push({ name, classname: attributes.classname, status, suiteTimestamp });
  }

  if (mappedResults.length !== 1) {
    throw new Error(
      `Expected exactly one JUnit result for ${target.testCaseKey}; found ${mappedResults.length}.`,
    );
  }
  const reportTimestamp = mappedResults[0].suiteTimestamp;
  if (!Number.isFinite(reportTimestamp)) {
    throw new Error("The matching JUnit result has no valid owning testsuite timestamp; freshness cannot be verified.");
  }
  const timestampAge = now.getTime() - reportTimestamp;
  const fileAge = now.getTime() - modifiedAt;
  if (
    timestampAge < -MAX_TIMESTAMP_SKEW_MS ||
    fileAge < -MAX_TIMESTAMP_SKEW_MS ||
    timestampAge > MAX_JUNIT_AGE_MS ||
    fileAge > MAX_JUNIT_AGE_MS ||
    Math.abs(modifiedAt - reportTimestamp) > MAX_JUNIT_AGE_MS
  ) {
    throw new Error("JUnit report is stale or its matching suite timestamp does not match the report file.");
  }
  if (mappedResults[0].status === "Skipped") {
    throw new Error(`Skipped JUnit result for ${target.testCaseKey} cannot be published.`);
  }

  return {
    report: path.basename(reportPath),
    timestamp: new Date(reportTimestamp).toISOString(),
    ageMilliseconds: Math.max(0, now.getTime() - reportTimestamp),
    matchingTestcase: mappedResults[0].name,
    classname: mappedResults[0].classname,
    statusName: mappedResults[0].status,
  };
}

async function readJUnitResult(reportPath, mapping, target, now) {
  let modifiedAt;
  let xml;
  try {
    const metadata = await stat(reportPath);
    modifiedAt = metadata.mtimeMs;
    xml = await readFile(reportPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`JUnit report is missing: ${path.basename(reportPath)}.`);
    }
    throw error;
  }
  return parseJUnit(xml, mapping, target, reportPath, modifiedAt, now);
}

function validateCycle(cycle, target) {
  const escapedProjectKey = target.projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (
    cycle?.key !== target.cycleKey ||
    !new RegExp(`^${escapedProjectKey}-R\\d+$`).test(cycle.key ?? "") ||
    !isRecord(cycle.project) ||
    !Number.isInteger(Number(cycle.id)) ||
    !Number.isInteger(Number(cycle.project.id)) ||
    (typeof cycle.project.key === "string" &&
      cycle.project.key.trim() !== target.projectKey)
  ) {
    throw new Error("Zephyr cycle does not match the explicitly selected project and cycle.");
  }
  return cycle;
}

function validateProject(project, cycle, target) {
  if (
    project?.key !== target.projectKey ||
    String(project.id) !== String(cycle.project.id)
  ) {
    throw new Error("Zephyr cycle belongs to a different project than the selected project.");
  }
}

function validateExecution(execution, cycle, project, baseUrl, target) {
  const base = safeBaseUrl(baseUrl);
  const escapedProjectKey = target.projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let caseSelf;
  let cycleSelf;
  let projectSelf;
  try {
    caseSelf = new URL(execution?.testCase?.self);
    cycleSelf = new URL(execution?.testCycle?.self);
    projectSelf = new URL(execution?.project?.self);
  } catch {
    throw new Error("Existing Zephyr execution is missing valid project, cycle, or case links.");
  }

  const apiPath = base.pathname.replace(/\/+$/, "");
  const casePrefix = `${apiPath}/testcases/${target.testCaseKey}/versions/`;
  const expectedCyclePath = `${apiPath}/testcycles/${cycle.id}`;
  const expectedProjectPath = `${apiPath}/projects/${project.id}`;
  const version = caseSelf.pathname.slice(casePrefix.length);
  if (
    !new RegExp(`^${escapedProjectKey}-E\\d+$`).test(execution.key ?? "") ||
    !Number.isInteger(Number(execution.id)) ||
    caseSelf.origin !== base.origin ||
    !caseSelf.pathname.startsWith(casePrefix) ||
    !/^\d+$/.test(version) ||
    cycleSelf.origin !== base.origin ||
    cycleSelf.pathname !== expectedCyclePath ||
    String(execution.testCycle?.id) !== String(cycle.id) ||
    String(execution.project?.id) !== String(project.id) ||
    projectSelf.origin !== base.origin ||
    projectSelf.pathname !== expectedProjectPath
  ) {
    throw new Error("Existing Zephyr execution does not match the selected project, cycle, and case.");
  }
}

async function getStatusName(fetchImpl, baseUrl, token, execution) {
  const statusId = execution?.testExecutionStatus?.id;
  if (!Number.isInteger(Number(statusId))) {
    throw new Error("Existing Zephyr execution has no verifiable status ID.");
  }
  const status = await getJson(
    fetchImpl,
    endpoint(baseUrl, `/statuses/${encodeURIComponent(statusId)}`),
    token,
  );
  if (typeof status?.name !== "string" || !status.name.trim()) {
    throw new Error("Zephyr returned an execution status without a name.");
  }
  return status.name;
}

async function writeReport(report, directory, target, now) {
  await mkdir(directory, { recursive: true });
  const targetName = target
    ? `${target.projectKey}-${target.cycleKey}-${target.testCaseKey}`
    : "unresolved-target";
  const timestamp = now.toISOString().replace(/[:.]/g, "-");
  const reportPath = path.join(
    directory,
    `zephyr-existing-update-${targetName}-${timestamp}-${report.runId}.json`,
  );
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return reportPath;
}

export async function publishExistingZephyrExecution({
  target: targetInput,
  environment = process.env,
  mappingPath,
  junitReportPath,
  reportDirectory = DEFAULT_REPORT_DIRECTORY,
  fetchImpl = globalThis.fetch,
  writeOutput = (message) => process.stdout.write(message),
  now = () => new Date(),
} = {}) {
  const runId = randomUUID();
  const startedAt = now();
  let target;
  let report = {
    schemaVersion: 1,
    runId,
    generatedAt: startedAt.toISOString(),
    mode: "dry-run",
    outcome: "blocked",
    target: null,
    mapping: null,
    junitResult: null,
    existingExecution: null,
    update: {
      method: "PUT",
      httpStatus: null,
      responseAccepted: false,
      existingExecutionUpdated: false,
      executionCreated: false,
    },
    postUpdateVerification: {
      performed: false,
      passed: false,
      statusName: null,
    },
  };
  let updateWasAttempted = false;

  try {
    target = validateTarget(targetInput);
    report.target = target;
    const dryRun = isDryRun(environment);
    report.mode = dryRun ? "dry-run" : "live";
    const mapping = await readMapping(target, environment, mappingPath);
    report.mapping = mapping;

    const selectedReportPath = path.resolve(
      REPO_ROOT,
      junitReportPath ??
        environment.ZEPHYR_JUNIT_REPORT_PATH?.trim() ??
        DEFAULT_JUNIT_REPORT_PATH,
    );
    const junitResult = await readJUnitResult(
      selectedReportPath,
      mapping,
      target,
      startedAt,
    );
    report.junitResult = junitResult;

    if (dryRun) {
      report.outcome = "dry-run-valid";
      const reportPath = await writeReport(
        report,
        reportDirectory,
        target,
        startedAt,
      );
      writeOutput(
        `Zephyr update dry run passed for ${target.projectKey}/${target.cycleKey}/${target.testCaseKey}: ${junitResult.statusName}. No API requests were sent. Report: ${reportPath}\n`,
      );
      return { mode: "dry-run", reportPath, report };
    }

    const token = requiredValue(environment.ZEPHYR_API_TOKEN, "ZEPHYR_API_TOKEN");
    const baseUrl = environment.ZEPHYR_BASE_URL?.trim() || DEFAULT_BASE_URL;
    const cycle = validateCycle(
      await getJson(
        fetchImpl,
        endpoint(baseUrl, `/testcycles/${encodeURIComponent(target.cycleKey)}`),
        token,
      ),
      target,
    );
    const project = await getJson(
      fetchImpl,
      endpoint(baseUrl, `/projects/${encodeURIComponent(cycle.project.id)}`),
      token,
    );
    validateProject(project, cycle, target);

    let existingExecution;
    if (mapping.explicitExecution) {
      existingExecution = await getJson(
        fetchImpl,
        endpoint(baseUrl, `/testexecutions/${encodeURIComponent(mapping.explicitExecution.executionId)}`),
        token,
      );
      if (
        String(existingExecution?.id) !== String(mapping.explicitExecution.executionId) ||
        existingExecution?.key !== mapping.explicitExecution.executionKey
      ) {
        throw new Error("Zephyr execution does not match the explicitly mapped execution ID and key.");
      }
    } else {
      const executions = await getJson(
        fetchImpl,
        endpoint(baseUrl, "/testexecutions", {
          projectKey: target.projectKey,
          testCycle: target.cycleKey,
          testCase: target.testCaseKey,
          maxResults: 1000,
          startAt: 0,
        }),
        token,
      );
      if (
        !Array.isArray(executions?.values) ||
        executions.total !== 1 ||
        executions.values.length !== 1 ||
        executions.isLast === false
      ) {
        throw new Error(
          `Expected exactly one existing execution for ${target.testCaseKey} in ${target.cycleKey}; found ${executions?.total ?? executions?.values?.length ?? "an invalid response"}. No update was sent.`,
        );
      }
      [existingExecution] = executions.values;
    }
    validateExecution(existingExecution, cycle, project, baseUrl, target);

    const executionBefore = await getJson(
      fetchImpl,
      endpoint(
        baseUrl,
        `/testexecutions/${encodeURIComponent(existingExecution.id)}`,
      ),
      token,
    );
    validateExecution(executionBefore, cycle, project, baseUrl, target);
    if (
      String(executionBefore.id) !== String(existingExecution.id) ||
      executionBefore.key !== existingExecution.key
    ) {
      throw new Error("Zephyr returned a different execution during pre-update verification.");
    }
    const statusBefore = await getStatusName(
      fetchImpl,
      baseUrl,
      token,
      executionBefore,
    );
    report.existingExecution = {
      id: executionBefore.id,
      key: executionBefore.key,
      statusBefore,
    };

    updateWasAttempted = true;
    let updateResponse;
    try {
      updateResponse = await fetchImpl(
        endpoint(
          baseUrl,
          `/testexecutions/${encodeURIComponent(executionBefore.id)}`,
        ),
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ statusName: junitResult.statusName }),
        },
      );
    } catch {
      throw new Error(
        `Zephyr update failed before receiving a response; do not retry until execution ${executionBefore.key} is checked.`,
      );
    }
    report.update.httpStatus = updateResponse.status;
    if (!updateResponse.ok) {
      throw new Error(
        `Zephyr execution update failed with HTTP ${updateResponse.status}; no retry or create fallback was attempted.`,
      );
    }
    report.update.responseAccepted = true;
    let executionAfter;
    let statusAfter;
    try {
      executionAfter = await getJson(
        fetchImpl,
        endpoint(
          baseUrl,
          `/testexecutions/${encodeURIComponent(executionBefore.id)}`,
        ),
        token,
      );
      validateExecution(executionAfter, cycle, project, baseUrl, target);
      if (
        String(executionAfter.id) !== String(executionBefore.id) ||
        executionAfter.key !== executionBefore.key
      ) {
        throw new Error("Zephyr returned a different execution after the update.");
      }
      statusAfter = await getStatusName(
        fetchImpl,
        baseUrl,
        token,
        executionAfter,
      );
    } catch {
      report.postUpdateVerification = {
        performed: true,
        passed: false,
        statusName: null,
      };
      throw new Error(
        `Zephyr returned HTTP ${updateResponse.status}, but read-only verification failed; do not retry. Check execution ${executionBefore.key}.`,
      );
    }
    report.postUpdateVerification = {
      performed: true,
      passed: statusAfter === junitResult.statusName,
      statusName: statusAfter,
      executionId: executionAfter.id,
      executionKey: executionAfter.key,
      projectKey: target.projectKey,
      cycleKey: target.cycleKey,
      testCaseKey: target.testCaseKey,
    };
    if (statusAfter !== junitResult.statusName) {
      throw new Error(
        `Zephyr returned HTTP ${updateResponse.status}, but execution ${executionBefore.key} has status "${statusAfter}" instead of "${junitResult.statusName}"; do not retry.`,
      );
    }

    report.outcome = "updated-existing-execution";
    report.update.existingExecutionUpdated = true;
    const reportPath = await writeReport(
      report,
      reportDirectory,
      target,
      startedAt,
    );
    writeOutput(
      `Updated existing Zephyr execution ${executionAfter.key} (${executionAfter.id}) for ${target.projectKey}/${target.cycleKey}/${target.testCaseKey}: ${statusBefore} -> ${statusAfter}; HTTP ${updateResponse.status}. Report: ${reportPath}\n`,
    );
    return { mode: "updated-existing-execution", reportPath, report };
  } catch (error) {
    report.outcome = updateWasAttempted
      ? "update-failed-or-unverified"
      : "blocked";
    report.error = error instanceof Error ? error.message : "Zephyr update failed.";
    let reportPath;
    try {
      reportPath = await writeReport(
        report,
        reportDirectory,
        target,
        startedAt,
      );
    } catch {
      throw new Error(
        `${report.error} A failure report could not be saved; do not retry until the Zephyr execution is checked.`,
      );
    }
    throw new Error(`${report.error} Report: ${reportPath}`);
  }
}

export function getTargetFromEnvironment(environment = process.env) {
  return validateTarget({
    projectKey: environment.ZEPHYR_PROJECT_KEY,
    cycleKey: environment.ZEPHYR_TEST_CYCLE_KEY,
    testCaseKey: environment.ZEPHYR_TEST_CASE_KEY,
  });
}
