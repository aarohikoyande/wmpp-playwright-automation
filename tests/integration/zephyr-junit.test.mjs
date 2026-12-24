import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createZephyrFormData,
  getImportUrl,
  mapJUnitXml,
  publishZephyrResults,
  rejectExistingCycleKey,
} from "../../src/integration/zephyr/publish-zephyr-results.mjs";

const workbookPath = path.resolve(
  "test-data",
  "wmpp",
  "WMPP_LA_Test_Repository.xlsx",
);
const activeReferralXml =
  '<?xml version="1.0" encoding="UTF-8"?><testsuites tests="1"><testsuite name="WMPP referral listing"><testcase name="WMPP Local Authority referral listing navigation › Select the Active referrals tab"/></testsuite></testsuites>';

async function createTemporaryInputs(t, xml = activeReferralXml) {
  const directory = await mkdtemp(path.join(tmpdir(), "zephyr-junit-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const junitReportPath = path.join(directory, "zephyr-results.xml");
  await writeFile(junitReportPath, xml, "utf8");
  return {
    directory,
    junitReportPath,
    dryRunReportDirectory: path.join(directory, "dry-run-reports"),
  };
}

function dryRunEnvironment(overrides = {}) {
  return {
    ZEPHYR_DRY_RUN: "true",
    ZEPHYR_PROJECT_KEY: "WPB",
    ZEPHYR_TEST_CYCLE_NAME: "WPB-R61 dry-run verification",
    ...overrides,
  };
}

const mapping = {
  testName: "Verify LA dashboard",
  playwrightTestId: "WMPP-LA-AUTH-006; Verify LA dashboard",
  automationStatus: "Automated",
  zephyrTestCaseKey: "WMPP-T123",
};

test("adds the confirmed Zephyr key to a mapped JUnit testcase", () => {
  const xml = '<testsuites><testsuite><testcase name="WMPP Local Authority Login › Verify LA dashboard"/></testsuite></testsuites>';
  assert.equal(
    mapJUnitXml(xml, [mapping], "WMPP"),
    '<testsuites><testsuite><testcase name="WMPP-T123 WMPP Local Authority Login › Verify LA dashboard"/></testsuite></testsuites>',
  );
});

test("escapes mapped testcase names and avoids duplicating an existing matching key", () => {
  const xml = '<testsuites><testsuite><testcase name="WMPP Local Authority Login › WMPP-T123 Verify LA &amp; dashboard"/></testsuite></testsuites>';
  const existingNameMapping = {
    ...mapping,
    testName: "WMPP-T123 Verify LA & dashboard",
    playwrightTestId: "",
  };
  assert.equal(
    mapJUnitXml(xml, [existingNameMapping], "WMPP"),
    xml,
  );
});

test("rejects tests without an automated Zephyr mapping", () => {
  const xml = '<testsuites><testsuite><testcase name="Verify LA dashboard"/></testsuite></testsuites>';
  assert.throws(
    () => mapJUnitXml(xml, [{ ...mapping, automationStatus: "Planned" }], "WMPP"),
    /no confirmed mapping/,
  );
});

test("rejects mappings whose keys belong to a different project", () => {
  const xml = '<testsuites><testsuite><testcase name="Verify LA dashboard"/></testsuite></testsuites>';
  assert.throws(
    () => mapJUnitXml(xml, [{ ...mapping, zephyrTestCaseKey: "OTHER-T123" }], "WMPP"),
    /no confirmed mapping/,
  );
});

test("rejects ambiguous mappings instead of choosing one", () => {
  const xml = '<testsuites><testsuite><testcase name="Verify LA dashboard"/></testsuite></testsuites>';
  assert.throws(
    () => mapJUnitXml(xml, [mapping, { ...mapping, zephyrTestCaseKey: "WMPP-T456" }], "WMPP"),
    /multiple mappings/,
  );
});

test("puts project and auto-create options in the endpoint query", () => {
  const url = new URL(
    getImportUrl("https://eu.api.zephyrscale.smartbear.com/v2", "WMPP"),
  );
  assert.equal(url.pathname, "/v2/automations/executions/junit");
  assert.equal(url.searchParams.get("projectKey"), "WMPP");
  assert.equal(url.searchParams.get("autoCreateTestCases"), "false");
});

test("sends the XML file and cycle customization as multipart fields", async () => {
  const form = createZephyrFormData("<testsuites/>", "Regression run");
  const file = form.get("file");
  const cycle = form.get("testCycle");

  assert.equal(file.name, "zephyr-results.xml");
  assert.equal(file.type, "application/xml");
  assert.equal(await file.text(), "<testsuites/>");
  assert.equal(cycle.type, "application/json");
  assert.deepEqual(JSON.parse(await cycle.text()), { name: "Regression run" });
});

test("rejects an existing-cycle key instead of treating it as a cycle selector", () => {
  assert.throws(
    () => rejectExistingCycleKey("WMPP-R123"),
    /cannot select an existing cycle/,
  );
  assert.doesNotThrow(() => rejectExistingCycleKey(""));
});

test("dry run resolves WPB-T315, writes a local summary, and sends no network requests", async (t) => {
  const inputs = await createTemporaryInputs(t);
  let networkRequests = 0;
  let output = "";

  const result = await publishZephyrResults({
    environment: dryRunEnvironment(),
    junitReportPath: inputs.junitReportPath,
    workbookPath,
    dryRunReportDirectory: inputs.dryRunReportDirectory,
    fetchImpl: async () => {
      networkRequests += 1;
      throw new Error("Dry run must not invoke fetch.");
    },
    writeOutput: (message) => {
      output += message;
    },
    now: () => new Date("2026-12-08T10:00:00.000Z"),
  });

  assert.equal(networkRequests, 0);
  assert.equal(result.mode, "dry-run");
  assert.deepEqual(result.summary, {
    total: 1,
    passed: 1,
    failed: 0,
    skipped: 0,
  });
  assert.match(output, /Project: WPB/);
  assert.match(output, /Test cycle: WPB-R61 dry-run verification/);
  assert.match(output, /Test case: WPB-T315/);
  assert.match(output, /no network requests were sent/);

  const dryRunReport = JSON.parse(await readFile(result.reportPath, "utf8"));
  assert.equal(dryRunReport.mode, "dry-run");
  assert.equal(dryRunReport.zephyrTestCaseKey, "WPB-T315");
  assert.deepEqual(
    {
      publishingGranularity: dryRunReport.publishingGranularity,
      testStepResultsPublished: dryRunReport.testStepResultsPublished,
      stepLevelPublishingStatus: dryRunReport.stepLevelPublishingStatus,
      publishingNote: dryRunReport.publishingNote,
    },
    {
      publishingGranularity: "TEST_CASE_LEVEL",
      testStepResultsPublished: false,
      stepLevelPublishingStatus: "NOT_IMPLEMENTED",
      publishingNote: "JUnit testcase-level results are mapped to Zephyr executions. Individual Zephyr test-step results are not published.",
    },
  );
  assert.equal(dryRunReport.executionSummary.wpbT315Executions, 1);
  assert.deepEqual(
    {
      total: dryRunReport.executionSummary.total,
      passed: dryRunReport.executionSummary.passed,
      failed: dryRunReport.executionSummary.failed,
      skipped: dryRunReport.executionSummary.skipped,
    },
    { total: 1, passed: 1, failed: 0, skipped: 0 },
  );
  assert.equal(dryRunReport.executions[0].zephyrTestCaseKey, "WPB-T315");
  assert.equal(dryRunReport.executions[0].status, "passed");
});

test("missing and unsupported dry-run settings block before any network request", async (t) => {
  const inputs = await createTemporaryInputs(t);

  for (const [label, dryRunValue] of [
    ["missing", undefined],
    ["unsupported", "sometimes"],
  ]) {
    const environment = dryRunEnvironment({
      ZEPHYR_DRY_RUN: dryRunValue,
    });
    if (dryRunValue === undefined) {
      delete environment.ZEPHYR_DRY_RUN;
    }

    let networkRequests = 0;
    await assert.rejects(
      publishZephyrResults({
        environment,
        junitReportPath: inputs.junitReportPath,
        workbookPath,
        dryRunReportDirectory: inputs.dryRunReportDirectory,
        fetchImpl: async () => {
          networkRequests += 1;
        },
      }),
      /ZEPHYR_DRY_RUN must be explicitly set to true or false/,
      label,
    );
    assert.equal(networkRequests, 0, `${label} setting must not make requests`);
  }
});

test("missing project configuration and malformed JUnit XML block dry-run", async (t) => {
  const inputs = await createTemporaryInputs(
    t,
    '<testsuites><testcase name="Select the Active referrals tab">',
  );
  let networkRequests = 0;
  const fetchImpl = async () => {
    networkRequests += 1;
  };

  await assert.rejects(
    publishZephyrResults({
      environment: dryRunEnvironment({ ZEPHYR_PROJECT_KEY: "" }),
      junitReportPath: inputs.junitReportPath,
      workbookPath,
      dryRunReportDirectory: inputs.dryRunReportDirectory,
      fetchImpl,
    }),
    /ZEPHYR_PROJECT_KEY is missing/,
  );

  await assert.rejects(
    publishZephyrResults({
      environment: dryRunEnvironment(),
      junitReportPath: inputs.junitReportPath,
      workbookPath,
      dryRunReportDirectory: inputs.dryRunReportDirectory,
      fetchImpl,
    }),
    /JUnit report is not a valid testsuite document/,
  );
  assert.equal(networkRequests, 0);
});

test("explicit false enters publishing only through the injected fetch", async (t) => {
  const inputs = await createTemporaryInputs(t);
  let networkRequests = 0;
  let requestUrl;
  let requestMethod;
  let requestXml;
  let requestCycle;
  let output = "";

  await publishZephyrResults({
    environment: {
      ZEPHYR_DRY_RUN: "false",
      ZEPHYR_API_TOKEN: "test-only-token",
      ZEPHYR_PROJECT_KEY: "WPB",
      ZEPHYR_TEST_CYCLE_NAME: "WPB-R61 mocked publish verification",
    },
    junitReportPath: inputs.junitReportPath,
    workbookPath,
    dryRunReportDirectory: inputs.dryRunReportDirectory,
    fetchImpl: async (url, options) => {
      networkRequests += 1;
      requestUrl = url;
      requestMethod = options.method;
      requestXml = await options.body.get("file").text();
      requestCycle = JSON.parse(await options.body.get("testCycle").text());
      return { ok: true, status: 200, statusText: "OK" };
    },
    writeOutput: (message) => {
      output += message;
    },
  });

  assert.equal(networkRequests, 1);
  assert.equal(requestMethod, "POST");
  assert.equal(new URL(requestUrl).searchParams.get("projectKey"), "WPB");
  assert.equal(
    requestXml,
    '<?xml version="1.0" encoding="UTF-8"?><testsuites tests="1"><testsuite name="WMPP referral listing"><testcase name="WPB-T315 WMPP Local Authority referral listing navigation › Select the Active referrals tab"/></testsuite></testsuites>',
  );
  assert.deepEqual(requestCycle, { name: "WPB-R61 mocked publish verification" });
  assert.match(output, /created a test cycle/);
  assert.doesNotMatch(output, /test-only-token/);
  await assert.rejects(readdir(inputs.dryRunReportDirectory), { code: "ENOENT" });
});
