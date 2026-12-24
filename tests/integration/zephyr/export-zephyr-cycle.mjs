import { mkdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

const DEFAULT_BASE_URL =
  "https://api.zephyrscale.smartbear.com/v2";

const PAGE_SIZE = 1000;

function getArguments(args) {
  const index = args.findIndex((arg) => arg === "--cycle");

  const inline = args.find((arg) => arg.startsWith("--cycle="));
  const cycle = inline
    ? inline.slice("--cycle=".length)
    : index >= 0
      ? args[index + 1]
      : null;

  if (!cycle || cycle.startsWith("--")) {
    throw new Error("Usage: node scripts/zephyr/export-zephyr-cycle.mjs --cycle WPB-R61");
  }

  return cycle.trim();
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function safeBaseUrl(value) {
  const url = new URL(value);

  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid ZEPHYR_BASE_URL.");
  }

  return url;
}

function endpoint(baseUrl, resource, params = {}) {
  const url = safeBaseUrl(baseUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${resource}`;

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }

  return url;
}

async function getJson(url, token) {
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} for ${url.pathname}`);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

async function getPaged({
  baseUrl,
  token,
  resource,
  params = {},
  pageSize = PAGE_SIZE,
}) {
  const records = [];
  let startAt = 0;
  let expectedTotal = null;

  for (let pageCount = 0; pageCount < 10000; pageCount += 1) {
    const page = await getJson(
      endpoint(baseUrl, resource, {
        ...params,
        maxResults: pageSize,
        startAt,
      }),
      token,
    );

    if (
      !Array.isArray(page.values) ||
      !Number.isInteger(page.startAt) ||
      page.startAt !== startAt
    ) {
      throw new Error(`Invalid pagination response from ${resource}`);
    }

    if (page.total !== undefined) {
      if (!Number.isInteger(page.total) || page.total < 0) {
        throw new Error(`Invalid total returned by ${resource}`);
      }

      if (expectedTotal !== null && page.total !== expectedTotal) {
        throw new Error(`Total changed during pagination for ${resource}`);
      }

      expectedTotal = page.total;
    }

    records.push(...page.values);

    if (records.length > 1000000) {
      throw new Error("Export exceeded the safety limit of one million records.");
    }

    if (
      page.isLast === true ||
      page.next === null ||
      (expectedTotal !== null && records.length === expectedTotal)
    ) {
      if (expectedTotal !== null && records.length !== expectedTotal) {
        throw new Error(`Incomplete pagination for ${resource}`);
      }
      return records;
    }

    if (page.values.length === 0) {
      throw new Error(`Pagination stopped unexpectedly for ${resource}`);
    }

    startAt += page.values.length;

    if (page.isLast === undefined && page.next === undefined &&
        page.values.length < page.maxResults) {
      return records;
    }
  }

  throw new Error(`Pagination safety limit reached for ${resource}`);
}

async function getOptional(url, token) {
  try {
    return await getJson(url, token);
  } catch (error) {
    if (error.status === 404 || error.status === 422) {
      return null;
    }
    throw error;
  }
}

async function getTestCaseDetails(key, baseUrl, token) {
  const details = await getJson(
    endpoint(baseUrl, `/testcases/${encodeURIComponent(key)}`),
    token,
  );

  let steps = null;
  let script = null;

  try {
    steps = await getPaged({
      baseUrl,
      token,
      resource: `/testcases/${encodeURIComponent(key)}/teststeps`,
      pageSize: 100,
    });
  } catch (error) {
    if (error.status !== 422) throw error;

    script = await getOptional(
      endpoint(baseUrl, `/testcases/${encodeURIComponent(key)}/testscript`),
      token,
    );
  }

  return { details, steps, script };
}

async function getExecutionSteps(execution, baseUrl, token) {
  const identifier = execution.key ?? execution.id;

  if (!identifier) return null;

  return getPaged({
    baseUrl,
    token,
    resource: `/testexecutions/${encodeURIComponent(identifier)}/teststeps`,
    pageSize: 100,
  });
}

async function getCaseHistory(key, baseUrl, token, projectKey) {
  return getPaged({
    baseUrl,
    token,
    resource: "/testexecutions",
    params: {
      projectKey,
      testCase: key,
    },
  });
}

function getTestCaseKey(execution, projectKey, baseUrl) {
  const directKey = typeof execution?.testCase?.key === "string"
    ? execution.testCase.key.trim()
    : "";
  const keyPattern = new RegExp(
    `^${projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-T\\d+$`,
  );
  if (directKey) {
    return keyPattern.test(directKey) ? directKey : null;
  }

  const selfLink = execution?.testCase?.self;
  if (typeof selfLink !== "string" || !selfLink) {
    return null;
  }

  let base;
  let self;
  try {
    base = safeBaseUrl(baseUrl);
    self = new URL(selfLink);
  } catch {
    return null;
  }
  if (
    self.origin !== base.origin ||
    self.username ||
    self.password ||
    self.search ||
    self.hash
  ) {
    return null;
  }

  const testcasePrefix = `${base.pathname.replace(/\/+$/, "")}/testcases/`;
  if (!self.pathname.startsWith(testcasePrefix)) {
    return null;
  }
  const match = /^([^/]+)\/versions\/\d+$/.exec(
    self.pathname.slice(testcasePrefix.length),
  );
  if (!match) {
    return null;
  }

  let key;
  try {
    key = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return keyPattern.test(key) ? key : null;
}

async function writeReport(report, cycleKey) {
  const directory = path.join(ROOT, "reports", "zephyr");
  await mkdir(directory, { recursive: true });

  const output = path.join(directory, `${cycleKey}-full-export.json`);
  const temporary = `${output}.${process.pid}.tmp`;

  await writeFile(
    temporary,
    `${JSON.stringify(report, null, 2)}\n`,
    { encoding: "utf8", flag: "wx" },
  );

  await rename(temporary, output);
  return output;
}

async function main() {
  loadDotenv({
    path: path.join(ROOT, ".env"),
    quiet: true,
  });

  const cycleIdentifier = getArguments(process.argv.slice(2));
  const token = requiredEnv("ZEPHYR_API_TOKEN");
  const projectKey = requiredEnv("ZEPHYR_PROJECT_KEY");

  if (process.env.ZEPHYR_DRY_RUN?.trim().toLowerCase() !== "true") {
    throw new Error("ZEPHYR_DRY_RUN must be true. Export blocked.");
  }

  if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) {
    throw new Error("Invalid ZEPHYR_PROJECT_KEY.");
  }

  const baseUrl =
    process.env.ZEPHYR_BASE_URL?.trim() || DEFAULT_BASE_URL;

  const cycle = await getJson(
    endpoint(
      baseUrl,
      `/testcycles/${encodeURIComponent(cycleIdentifier)}`,
    ),
    token,
  );

  if (
    !cycle.key ||
    !cycle.key.startsWith(`${projectKey}-R`) ||
    (cycle.project?.key && cycle.project.key !== projectKey)
  ) {
    throw new Error("Cycle does not match the configured Zephyr project.");
  }

  process.stdout.write(`Reading executions for ${cycle.key}...\n`);

  const executions = await getPaged({
    baseUrl,
    token,
    resource: "/testexecutions",
    params: {
      projectKey,
      testCycle: cycle.key,
    },
  });

  const caseKeys = [
    ...new Set(
      executions
        .map((execution) => getTestCaseKey(execution, projectKey, baseUrl))
        .filter(Boolean),
    ),
  ].sort();

  const cases = [];

  for (const key of caseKeys) {
    process.stdout.write(`Reading test case ${key}...\n`);

    const testCase = await getTestCaseDetails(key, baseUrl, token);

    const caseExecutions = executions.filter(
      (execution) => getTestCaseKey(execution, projectKey, baseUrl) === key,
    );

    const executionDetails = [];

    for (const execution of caseExecutions) {
      executionDetails.push({
        execution,
        steps: await getExecutionSteps(execution, baseUrl, token),
      });
    }

    const history = await getCaseHistory(
      key,
      baseUrl,
      token,
      projectKey,
    );

    cases.push({
      testCaseKey: key,
      details: testCase.details,
      testSteps: testCase.steps,
      testScript: testCase.script,
      cycleExecutions: executionDetails,
      executionHistory: history,
    });
  }

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    exportMode: "READ_ONLY",
    cycle: {
      id: cycle.id,
      key: cycle.key,
      name: cycle.name,
      projectKey,
    },
    membership: {
      source: "Zephyr cycle-filtered execution records",
      executionRetrievalComplete: true,
      executionRecordCount: executions.length,
      distinctTestCaseCount: caseKeys.length,
      testCases: caseKeys,
      note: "Membership reflects all retrieved execution records for this cycle. Verify against the Zephyr UI if the cycle contains items not represented by execution records.",
    },
    executions,
    cases,
  };

  const output = await writeReport(report, cycle.key);

  process.stdout.write(
    `\nExport completed.\n` +
    `Cycle: ${cycle.key}\n` +
    `Execution records: ${executions.length}\n` +
    `Distinct test cases: ${caseKeys.length}\n` +
    `Report: ${path.relative(ROOT, output)}\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`Zephyr export failed: ${error.message}\n`);
  process.exitCode = 1;
});
