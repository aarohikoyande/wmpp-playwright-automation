import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import ExcelJS from "exceljs";
import {
  applyResults,
  buildDraftScenario,
  createSelection,
  parseArguments,
  readCaseDetails,
  requireDryRuns,
  retrieveCycleCases,
  runSelectedCases,
  validateDiscovery,
  validateGeneratedMapping,
  validateSelectedCases,
  writeCycleReports,
} from "../../src/integration/zephyr/zephyr-cycle-bdd-integration.mjs";

const baseUrl = "https://api.zephyrscale.smartbear.com/v2";
const token = "unit-test-token";
const environment = {
  ZEPHYR_PROJECT_KEY: "WPB",
  ZEPHYR_API_TOKEN: token,
  ZEPHYR_DRY_RUN: "true",
};

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test("requires explicit cycle and execution consent and validates options", () => {
  assert.deepEqual(parseArguments(["inspect", "--cycle=WPB-R61"]), {
    command: "inspect",
    cycle: "WPB-R61",
    cases: [],
    execute: false,
    approveMutations: false,
    browsers: ["chromium"],
    headed: false,
    testEnvironment: "",
  });
  assert.throws(() => parseArguments(["run", "--cycle", "WPB-R61", "--case", "WPB-T315"]), /--execute/);
  assert.throws(() => parseArguments(["run", "--case", "WPB-T315", "--execute"]), /explicit --cycle/);
  assert.throws(() => parseArguments(["inspect"]), /explicit --cycle/);
  assert.throws(() => parseArguments(["run", "--cycle", "WPB-R61", "--case", "WPB-T315", "--case", "WPB-T315", "--execute"]), /same test case/);
  assert.throws(() => parseArguments(["run", "--cycle", "WPB-R61", "--execute", "--browser", "safari"]), /--browser/);
  assert.deepEqual(parseArguments(["run", "--cycle", "WPB-R61", "--execute", "--browser", "firefox,webkit", "--headed", "--env", "testing"]).browsers, ["firefox", "webkit"]);
});

test("retrieves documented testcase fields and step data using GET only", async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    const parsedUrl = new URL(url);
    requests.push({ parsedUrl, options });
    if (parsedUrl.pathname.endsWith("/testcases/WPB-T315")) {
      return response({
        id: 315,
        key: "WPB-T315",
        name: "Referral listing",
        objective: "Verify listing behavior",
        precondition: "Given an authorized user",
        labels: ["regression"],
        priority: { name: "High" },
      });
    }
    if (parsedUrl.pathname.endsWith("/testcases/WPB-T315/teststeps")) {
      return response({
        startAt: 0,
        maxResults: 100,
        total: 1,
        isLast: true,
        values: [{
          inline: {
            description: "When the user opens referrals",
            testData: "password: sensitive-value",
            expectedResult: "Then the referrals page is visible",
          },
        }],
      });
    }
    assert.fail(`Unexpected request: ${parsedUrl.pathname}`);
  };

  const details = await readCaseDetails(fetchImpl, baseUrl, token, "WPB-T315");
  assert.equal(details.testCaseKey, "WPB-T315");
  assert.equal(details.testCaseId, 315);
  assert.equal(details.summary, "Referral listing");
  assert.equal(details.description, "Verify listing behavior");
  assert.equal(details.preconditions, "Given an authorized user");
  assert.deepEqual(details.labels, ["regression"]);
  assert.equal(details.testSteps[0].inline.expectedResult, "Then the referrals page is visible");
  assert.equal(details.testSteps[0].inline.testData, "password=[REDACTED]");
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ options }) => options.method === "GET"));
  assert.ok(requests.every(({ options }) => options.headers.Authorization === `Bearer ${token}`));
});

test("falls back to the documented testscript route only for step endpoint HTTP 422", async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    const parsedUrl = new URL(url);
    requests.push({ pathname: parsedUrl.pathname, method: options.method });
    if (parsedUrl.pathname.endsWith("/testcases/WPB-T315")) {
      return response({ id: 315, key: "WPB-T315", name: "BDD case" });
    }
    if (parsedUrl.pathname.endsWith("/teststeps")) return response({}, 422);
    if (parsedUrl.pathname.endsWith("/testscript")) return response({ type: "BDD", text: "Given a user" });
    assert.fail(`Unexpected request: ${parsedUrl.pathname}`);
  };

  const details = await readCaseDetails(fetchImpl, baseUrl, token, "WPB-T315");
  assert.equal(details.testSteps, null);
  assert.deepEqual(details.testScript, { type: "BDD", text: "Given a user" });
  assert.deepEqual(requests.map(({ pathname }) => pathname), [
    "/v2/testcases/WPB-T315",
    "/v2/testcases/WPB-T315/teststeps",
    "/v2/testcases/WPB-T315/testscript",
  ]);
  assert.ok(requests.every(({ method }) => method === "GET"));
});

test("cycle retrieval enriches execution-backed cases and never claims complete membership", async () => {
  const calls = [];
  const cycle = {
    id: 123,
    key: "WPB-R123",
    name: "Cycle 123",
    project: { id: 456, key: "WPB" },
  };
  const fetchImpl = async (url, options) => {
    const parsedUrl = new URL(url);
    calls.push({ parsedUrl, options });
    if (parsedUrl.pathname.endsWith("/testcycles/WPB-R123")) return response(cycle);
    if (parsedUrl.pathname.endsWith("/testexecutions")) {
      assert.equal(parsedUrl.searchParams.get("testCycle"), "WPB-R123");
      return response({
        startAt: 0,
        maxResults: 1000,
        total: 1,
        isLast: true,
        values: [{ testCase: { key: "WPB-T315" } }],
      });
    }
    if (parsedUrl.pathname.endsWith("/testcases/WPB-T315")) {
      return response({ id: 315, key: "WPB-T315", name: "Referral listing" });
    }
    if (parsedUrl.pathname.endsWith("/testcases/WPB-T315/teststeps")) {
      return response({ startAt: 0, maxResults: 100, total: 0, isLast: true, values: [] });
    }
    assert.fail(`Unexpected request: ${parsedUrl.pathname}`);
  };

  const report = await retrieveCycleCases({
    cycleIdentifier: "WPB-R123",
    environment,
    fetchImpl,
  });
  assert.equal(report.cycle.key, "WPB-R123");
  assert.equal(report.membership.complete, false);
  assert.match(report.membership.limitation, /unexecuted cycle members remain unknown/);
  assert.equal(report.cases[0].testCaseId, 315);
  assert.equal(report.cases[0].summary, "Referral listing");
  assert.equal(report.cases[0].classification, "FULL");
  assert.ok(calls.every(({ options }) => options.method === "GET"));
});

test("draft conversion preserves supplied Given/When/Then wording and rejects incomplete cases", () => {
  const testCase = {
    testCaseKey: "WPB-T316",
    summary: "Referral listing",
    preconditions: "Given an authorized user",
    testSteps: [{
      inline: {
        description: "When the user opens referrals",
        testData: "status: active",
        expectedResult: "Then the referrals page is visible",
      },
    }],
  };
  const draft = buildDraftScenario(testCase);
  assert.ok(draft.lines.includes("  @zephyr_WPB_T316"));
  assert.ok(draft.lines.includes("    Given an authorized user"));
  assert.ok(draft.lines.includes("    When the user opens referrals"));
  assert.ok(draft.lines.includes("    Then the referrals page is visible"));
  assert.equal(buildDraftScenario({ ...testCase, testSteps: [{ inline: { description: "", expectedResult: "" } }] }), null);
});

test("only observed FULL mappings with reviewed execution safety can be selected", () => {
  const report = {
    projectKey: "WPB",
    cases: [{ testCaseKey: "WPB-T315" }],
  };
  const mapping = {
    projectKey: "WPB",
    entries: [{
      zephyrKey: "WPB-T315",
      coverageClassification: "FULL",
      executionMapping: {
        spec: "tests/functional/bdd-generated/wmpp-la-referral-listing.feature.spec.js",
        feature: "tests/features/wmpp-la-referral-listing.feature",
        testTitle: "Select the Active referrals tab",
        testTag: "@zephyr_WPB_T315",
        executionSafety: "read-only",
      },
    }],
  };
  assert.equal(validateSelectedCases(report, mapping, ["WPB-T315"], false).length, 1);
  assert.throws(() => validateSelectedCases(report, mapping, ["WPB-T316"], false), /not present in the selected cycle/);
  assert.throws(() => validateSelectedCases(report, {
    ...mapping,
    entries: [{ ...mapping.entries[0], coverageClassification: "PARTIAL" }],
  }, ["WPB-T315"], false), /exactly one FULL execution mapping/);
  assert.throws(() => validateSelectedCases(report, {
    ...mapping,
    entries: [{
      ...mapping.entries[0],
      executionMapping: { ...mapping.entries[0].executionMapping, executionSafety: "business-record-mutation" },
    }],
  }, ["WPB-T315"], false), /explicit approval/);
});

function cycleFixture() {
  const mapping = {
    spec: "tests/functional/bdd-generated/wmpp-la-referral-listing.feature.spec.js",
    feature: "tests/features/wmpp-la-referral-listing.feature",
    testTitle: "Select the Active referrals tab",
    testTag: "@zephyr_WPB_T315",
    executionSafety: "read-only",
    zephyrExecutions: [{ cycleKey: "WPB-R61", executionKey: "WPB-E15862", executionId: 4468638357 }],
  };
  return {
    mapping,
    manifest: {
      projectKey: "WPB",
      entries: [
        { zephyrKey: "WPB-T315", coverageClassification: "FULL", executionMapping: mapping },
        { zephyrKey: "WPB-T316", coverageClassification: "PARTIAL", executionMapping: null },
      ],
    },
    report: {
      projectKey: "WPB",
      cycle: { key: "WPB-R61" },
      membership: { complete: false },
      cases: [
        {
          testCaseKey: "WPB-T315",
          classification: "FULL",
          executions: [
            { key: "WPB-E15853", id: 123 },
            { key: "WPB-E15862", id: 4468638357 },
          ],
        },
        { testCaseKey: "WPB-T316", classification: "PARTIAL", executions: [] },
      ],
    },
    options: parseArguments(["run", "--cycle", "WPB-R61", "--case", "WPB-T315", "--execute"]),
  };
}

test("requires both dry-run flags and blocks incomplete cycle-wide membership", () => {
  assert.throws(() => requireDryRuns({ JIRA_DRY_RUN: "false", ZEPHYR_DRY_RUN: "true" }), /JIRA_DRY_RUN/);
  assert.throws(() => requireDryRuns({ JIRA_DRY_RUN: "true" }), /ZEPHYR_DRY_RUN/);
  assert.doesNotThrow(() => requireDryRuns({ JIRA_DRY_RUN: "true", ZEPHYR_DRY_RUN: "true" }));
  const { report, manifest, options } = cycleFixture();
  assert.throws(() => createSelection(report, manifest, { ...options, cases: [] }), /membership is not verified/);
});

test("selects only observed FULL cases and reports partial and duplicate mappings", () => {
  const { report, manifest, options } = cycleFixture();
  const selection = createSelection(report, manifest, { ...options, cases: ["WPB-T315", "WPB-T316", "WPB-T999"] });
  assert.deepEqual(selection.mappings.map((mapping) => mapping.key), ["WPB-T315"]);
  assert.equal(selection.rows[0].duplicateExecutions, true);
  assert.equal(selection.rows[0].syncPreparation.executionKey, "WPB-E15862");
  assert.equal(selection.rows[1].status, "unmapped");
  assert.equal(selection.rows[2].status, "invalid");

  const duplicate = { ...manifest, entries: [...manifest.entries, { ...manifest.entries[0] }] };
  const rejected = createSelection(report, duplicate, options);
  assert.equal(rejected.rows[0].status, "invalid");
  assert.equal(rejected.mappings.length, 0);
  const malformed = {
    ...manifest,
    entries: [{ ...manifest.entries[0], coverageClassification: "UNKNOWN" }],
  };
  assert.equal(createSelection(report, malformed, options).rows[0].status, "invalid");
});

test("validates the generated feature identity and exact discovered browser tests", async () => {
  const { mapping } = cycleFixture();
  const generated = await readFile(mapping.spec, "utf8");
  const feature = await readFile(mapping.feature, "utf8");
  const fullMapping = { ...mapping, key: "WPB-T315" };
  assert.doesNotThrow(() => validateGeneratedMapping(fullMapping, generated, feature));
  assert.throws(() => validateGeneratedMapping({ ...fullMapping, testTitle: "Wrong title" }, generated, feature), /same feature scenario/);
  const discovery = {
    suites: [{
      specs: [{
        file: "functional/bdd-generated/wmpp-la-referral-listing.feature.spec.js",
        title: mapping.testTitle,
        tags: ["zephyr_WPB_T315"],
        tests: [{ projectName: "bdd-chromium" }, { projectName: "bdd-firefox" }],
      }],
    }],
  };
  assert.doesNotThrow(() => validateDiscovery(discovery, [fullMapping], ["chromium", "firefox"]));
  assert.throws(() => validateDiscovery(discovery, [fullMapping], ["chromium"]), /unexpected or duplicate/);
  assert.throws(() => validateDiscovery(discovery, [fullMapping], ["chromium", "firefox", "webkit"]), /2 of 3/);
  discovery.suites[0].specs[0].tags = ["zephyr_WPB_T315_other"];
  assert.throws(() => validateDiscovery(discovery, [fullMapping], ["chromium", "firefox"]), /unexpected/);
});

test("records exact browser results and blocks ambiguous synchronization preparation", () => {
  const { report, manifest, options, mapping } = cycleFixture();
  const selected = createSelection(report, manifest, options);
  const results = {
    results: {
      functional: [{
        file: mapping.spec, name: mapping.testTitle, tags: [mapping.testTag],
        projectName: "bdd-chromium", status: "passed", durationMs: 42, errors: [], attachments: [],
      }],
    },
  };
  applyResults(selected.rows, selected.mappings, ["chromium"], results);
  assert.equal(selected.rows[0].status, "passed");
  assert.equal(selected.rows[0].syncPreparation.candidateStatus, "Pass");
  assert.throws(() => applyResults(createSelection(report, manifest, options).rows, selected.mappings, ["firefox"], results), /unexpected/);

  const multi = createSelection(report, manifest, options);
  results.results.functional.push({ ...results.results.functional[0], projectName: "bdd-firefox", status: "failed" });
  applyResults(multi.rows, multi.mappings, ["chromium", "firefox"], results);
  assert.equal(multi.rows[0].status, "failed");
  assert.equal(multi.rows[0].syncPreparation.status, "not-ready");
});

test("blocked cycle-wide execution writes a summary without launching Playwright", async () => {
  const { report, manifest, options } = cycleFixture();
  let saved;
  const outcome = await runSelectedCases({ ...options, cases: [] }, {
    environment: { JIRA_DRY_RUN: "true", ZEPHYR_DRY_RUN: "true", ZEPHYR_PROJECT_KEY: "WPB" },
    read: async () => JSON.stringify(manifest),
    retrieveCases: async () => report,
    spawn: () => assert.fail("Blocked runs must not launch Playwright."),
    saveReports: async (summary) => { saved = summary; return { json: "summary.json", excel: "summary.xlsx" }; },
  });
  assert.equal(outcome.exitCode, 1);
  assert.equal(saved.executionStarted, false);
  assert.match(saved.error, /membership is not verified/);
  assert.equal(saved.cases.length, 2);
});

test("runs only the preflight-verified selected case and never invokes a publisher", async () => {
  const { report, manifest, options, mapping } = cycleFixture();
  const generated = await readFile(mapping.spec, "utf8");
  const feature = await readFile(mapping.feature, "utf8");
  const calls = [];
  let saved;
  const result = await runSelectedCases(options, {
    environment: { JIRA_DRY_RUN: "true", ZEPHYR_DRY_RUN: "true", ZEPHYR_PROJECT_KEY: "WPB" },
    retrieveCases: async () => report,
    read: async (file) => {
      if (String(file).endsWith("zephyr-playwright-mapping.json")) return JSON.stringify(manifest);
      if (String(file).endsWith("wmpp-la-referral-listing.feature.spec.js")) return generated;
      if (String(file).endsWith("wmpp-la-referral-listing.feature")) return feature;
      if (String(file).endsWith("-results.json")) return JSON.stringify({
        results: { functional: [{
          file: mapping.spec, name: mapping.testTitle, tags: [mapping.testTag],
          projectName: "bdd-chromium", status: "passed", durationMs: 5, errors: [], attachments: [],
        }] },
      });
      assert.fail(`Unexpected read: ${file}`);
    },
    statFile: async () => ({ isFile: () => true, size: 1 }),
    spawn: (_command, args, settings) => {
      calls.push({ args, settings });
      assert.equal(settings.env.JIRA_DRY_RUN, "true");
      assert.equal(settings.env.ZEPHYR_DRY_RUN, "true");
      if (args.includes("--list")) return {
        status: 0,
        stdout: JSON.stringify({ suites: [{ specs: [{
          file: "functional/bdd-generated/wmpp-la-referral-listing.feature.spec.js",
          title: mapping.testTitle, tags: ["zephyr_WPB_T315"], tests: [{ projectName: "bdd-chromium" }],
        }] }] }),
      };
      return { status: 0 };
    },
    saveReports: async (summary) => { saved = summary; return { json: "summary.json", excel: "summary.xlsx" }; },
  });
  assert.equal(result.exitCode, 0);
  assert.equal(calls.length, 3);
  assert.ok(calls[2].args.some((arg) => arg.includes("run-tests.mjs")));
  assert.ok(calls.every(({ args }) => !args.some((arg) => arg.includes("publish"))));
  assert.ok(calls[2].args.includes("--project=bdd-chromium"));
  assert.equal(saved.cases[0].status, "passed");
  assert.equal(saved.cases[1].status, "unmapped");
  assert.equal(saved.zephyrWriteRequests, false);
});

test("never runs tests when discovery includes an unexpected scenario", async () => {
  const { report, manifest, options, mapping } = cycleFixture();
  const generated = await readFile(mapping.spec, "utf8");
  const feature = await readFile(mapping.feature, "utf8");
  let spawnCount = 0;
  const result = await runSelectedCases(options, {
    environment: { JIRA_DRY_RUN: "true", ZEPHYR_DRY_RUN: "true", ZEPHYR_PROJECT_KEY: "WPB" },
    retrieveCases: async () => report,
    read: async (file) => {
      if (String(file).endsWith("zephyr-playwright-mapping.json")) return JSON.stringify(manifest);
      if (String(file).endsWith(".spec.js")) return generated;
      if (String(file).endsWith(".feature")) return feature;
      assert.fail(`Unexpected read: ${file}`);
    },
    spawn: (_command, args) => {
      spawnCount += 1;
      if (!args.includes("--list")) return { status: 0 };
      return {
        status: 0,
        stdout: JSON.stringify({ suites: [{ specs: [{
          file: "functional/bdd-generated/other.feature.spec.js",
          title: mapping.testTitle,
          tags: ["zephyr_WPB_T315"],
          tests: [{ projectName: "bdd-chromium" }],
        }] }] }),
      };
    },
    saveReports: async () => ({ json: "summary.json", excel: "summary.xlsx" }),
  });
  assert.equal(spawnCount, 2);
  assert.equal(result.exitCode, 1);
  assert.equal(result.summary.executionStarted, false);
  assert.match(result.summary.error, /unexpected or duplicate/);
});

test("does not mark results ready for review if a required report is missing", async () => {
  const { report, manifest, options, mapping } = cycleFixture();
  const generated = await readFile(mapping.spec, "utf8");
  const feature = await readFile(mapping.feature, "utf8");
  const result = await runSelectedCases(options, {
    environment: { JIRA_DRY_RUN: "true", ZEPHYR_DRY_RUN: "true", ZEPHYR_PROJECT_KEY: "WPB" },
    retrieveCases: async () => report,
    read: async (file) => {
      if (String(file).endsWith("zephyr-playwright-mapping.json")) return JSON.stringify(manifest);
      if (String(file).endsWith(".spec.js")) return generated;
      if (String(file).endsWith(".feature")) return feature;
      if (String(file).endsWith("-results.json")) return JSON.stringify({ results: { functional: [{
        name: mapping.testTitle, file: mapping.spec, tags: [mapping.testTag],
        projectName: "bdd-chromium", status: "passed",
      }] } });
      assert.fail(`Unexpected read: ${file}`);
    },
    spawn: (_command, args) => args.includes("--list")
      ? { status: 0, stdout: JSON.stringify({ suites: [{ specs: [{
        file: "functional/bdd-generated/wmpp-la-referral-listing.feature.spec.js",
        title: mapping.testTitle, tags: ["zephyr_WPB_T315"], tests: [{ projectName: "bdd-chromium" }],
      }] }] }) }
      : { status: 0 },
    statFile: async () => { throw new Error("Missing report"); },
    saveReports: async () => ({ json: "summary.json", excel: "summary.xlsx" }),
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.summary.outcome, "incomplete");
  assert.equal(result.summary.cases[0].syncPreparation.status, "not-ready");
  assert.equal(result.summary.cases[0].syncPreparation.candidateStatus, undefined);
});

test("writes a separate cycle JSON and Excel summary containing unmapped cases", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "wmpp-cycle-report-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const summary = {
    runId: "unit-run",
    cases: [{ testCaseKey: "WPB-T316", selected: true, classification: "PARTIAL", status: "unmapped", reason: "Partial", results: [] }],
  };
  const output = await writeCycleReports(summary, root);
  const json = JSON.parse(await readFile(output.json, "utf8"));
  assert.equal(json.counts.unmapped, 1);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(output.excel);
  assert.equal(workbook.getWorksheet("Cycle Results").getRow(2).getCell(1).value, "WPB-T316");
  await assert.rejects(() => writeCycleReports(summary, root), /EEXIST/);
});
