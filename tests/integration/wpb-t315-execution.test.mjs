import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { publishWpbT315Execution } from "../../src/integration/zephyr/publish-wpb-t315-execution.mjs";
import {
  getTargetFromEnvironment,
  publishExistingZephyrExecution,
} from "../../src/integration/zephyr/zephyr-existing-execution-publisher.mjs";

const repoRoot = process.cwd();
const mappingPath = path.join(
  repoRoot,
  "test-data",
  "wmpp",
  "zephyr-playwright-mapping.json",
);
const spec = "tests/functional/bdd-generated/wmpp-la-referral-listing.feature.spec.js";
const title = "Select the Active referrals tab";
const baseUrl = "https://api.zephyrscale.smartbear.com/v2";
const target = {
  projectKey: "WPB",
  cycleKey: "WPB-R61",
  testCaseKey: "WPB-T315",
};
const cycle = {
  id: 125409017,
  key: "WPB-R61",
  project: { id: 9100, key: "WPB" },
};
const project = { id: 9100, key: "WPB" };
const existingExecution = {
  id: 4468638357,
  key: "WPB-E15862",
  project: { id: project.id, self: `${baseUrl}/projects/${project.id}` },
  testCase: { self: `${baseUrl}/testcases/WPB-T315/versions/1` },
  testCycle: {
    id: cycle.id,
    self: `${baseUrl}/testcycles/${cycle.id}`,
  },
  testExecutionStatus: { id: 6417873 },
};

function junit(timestamp, { status = "Pass", key } = {}) {
  const resultElement =
    status === "Fail"
      ? '<failure message="assertion failed"/>'
      : status === "Skipped"
        ? "<skipped/>"
        : "";
  const zephyrKey = key ? `${key} ` : "";
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<testsuites>",
    `<testsuite name="${spec}" timestamp="${timestamp.toISOString()}">`,
    `<testcase name="${zephyrKey}WMPP Local Authority referral listing navigation › ${title}" classname="functional\\bdd-generated\\wmpp-la-referral-listing.feature.spec.js">${resultElement}</testcase>`,
    "</testsuite>",
    "</testsuites>",
  ].join("");
}

async function createInputs(t, { xml, reportTimestamp = new Date() } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "zephyr-existing-update-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const junitReportPath = path.join(directory, "zephyr-results.xml");
  const reportDirectory = path.join(directory, "reports");
  await writeFile(junitReportPath, xml ?? junit(reportTimestamp), "utf8");
  return { directory, junitReportPath, reportDirectory, now: reportTimestamp };
}

async function createMapping(t, update) {
  const directory = await mkdtemp(
    path.join(repoRoot, "test-data", "wmpp", ".publisher-test-"),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  const manifest = JSON.parse(await readFile(mappingPath, "utf8"));
  update(manifest);
  const customPath = path.join(directory, "mapping.json");
  await writeFile(customPath, JSON.stringify(manifest), "utf8");
  return customPath;
}

function env(overrides = {}) {
  return {
    ZEPHYR_PROJECT_KEY: target.projectKey,
    ZEPHYR_TEST_CYCLE_KEY: target.cycleKey,
    ZEPHYR_TEST_CASE_KEY: target.testCaseKey,
    ...overrides,
  };
}

function liveEnv(overrides = {}) {
  return env({
    ZEPHYR_DRY_RUN: "false",
    ZEPHYR_API_TOKEN: "test-only-zephyr-token",
    ...overrides,
  });
}

function options(inputs, overrides = {}) {
  return {
    target,
    environment: env(),
    mappingPath,
    junitReportPath: inputs.junitReportPath,
    reportDirectory: inputs.reportDirectory,
    fetchImpl: async () => assert.fail("No network request was expected."),
    now: () => inputs.now,
    writeOutput: () => {},
    ...overrides,
  };
}

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: async () => body,
  };
}

function mockApi({
  cycleResponse = cycle,
  projectResponse = project,
  executions = [existingExecution],
  executionBefore = existingExecution,
  executionResponseStatus = 200,
  postExecution,
  updateResponse = response(200, {}),
  beforeStatus = { id: 6417873, name: "Not Executed" },
  afterStatus = { id: 6417874, name: "Pass" },
} = {}) {
  const requests = [];
  let updated = false;
  const fetchImpl = async (url, requestOptions) => {
    const parsedUrl = new URL(url);
    requests.push({ url: parsedUrl, options: requestOptions });
    const pathname = parsedUrl.pathname;

    if (requestOptions.method === "GET" && pathname.endsWith("/testcycles/WPB-R61")) {
      return response(200, cycleResponse);
    }
    if (requestOptions.method === "GET" && pathname.endsWith(`/projects/${cycle.project.id}`)) {
      return response(200, projectResponse);
    }
    if (requestOptions.method === "GET" && pathname.endsWith("/testexecutions")) {
      return response(200, {
        startAt: 0,
        maxResults: 1000,
        total: executions.length,
        isLast: true,
        values: executions,
      });
    }
    if (
      requestOptions.method === "GET" &&
      pathname.endsWith(`/testexecutions/${existingExecution.id}`)
    ) {
      if (executionResponseStatus !== 200) return response(executionResponseStatus, {});
      if (updated && postExecution) return response(200, postExecution);
      return response(200, {
        ...executionBefore,
        testExecutionStatus: {
          id: updated ? afterStatus.id : beforeStatus.id,
        },
      });
    }
    if (
      requestOptions.method === "GET" &&
      pathname.endsWith(`/statuses/${beforeStatus.id}`)
    ) {
      return response(200, beforeStatus);
    }
    if (
      requestOptions.method === "GET" &&
      pathname.endsWith(`/statuses/${afterStatus.id}`)
    ) {
      return response(200, afterStatus);
    }
    if (
      requestOptions.method === "PUT" &&
      pathname.endsWith(`/testexecutions/${existingExecution.id}`)
    ) {
      updated = true;
      return updateResponse;
    }
    assert.fail(`Unexpected API request: ${requestOptions.method} ${pathname}`);
  };
  return { fetchImpl, requests };
}

test("dry-run is the default, writes a report, and makes no API calls", async (t) => {
  const inputs = await createInputs(t);
  let calls = 0;
  const result = await publishExistingZephyrExecution(
    options(inputs, {
      environment: env(),
      fetchImpl: async () => {
        calls += 1;
        throw new Error("Dry-run unexpectedly called the API.");
      },
    }),
  );

  assert.equal(calls, 0);
  assert.equal(result.mode, "dry-run");
  assert.equal(result.report.mode, "dry-run");
  assert.deepEqual(result.report.target, target);
  assert.deepEqual(result.report.mapping.explicitExecution, {
    cycleKey: "WPB-R61",
    executionKey: "WPB-E15862",
    executionId: 4468638357,
  });
  assert.equal(result.report.junitResult.statusName, "Pass");
  assert.equal(result.report.update.method, "PUT");
  assert.equal(result.report.update.existingExecutionUpdated, false);
  assert.equal(result.report.update.executionCreated, false);
  assert.equal(result.report.postUpdateVerification.performed, false);
  assert.match(result.reportPath, /\.json$/);
  assert.doesNotMatch(JSON.stringify(result.report), /test-only-zephyr-token/);
  assert.deepEqual(JSON.parse(await readFile(result.reportPath, "utf8")), result.report);
});

test("environment target parsing requires all explicit target keys", () => {
  assert.deepEqual(getTargetFromEnvironment(env()), target);
  assert.throws(() => getTargetFromEnvironment({}), /ZEPHYR_PROJECT_KEY is missing/);
});

test("invalid or absent targets block without API requests and produce a report", async (t) => {
  const inputs = await createInputs(t);
  for (const invalidTarget of [
    undefined,
    { ...target, projectKey: "OTHER" },
    { ...target, cycleKey: "WPB-cycle" },
    { ...target, testCaseKey: "" },
  ]) {
    let calls = 0;
    await assert.rejects(
      publishExistingZephyrExecution(
        options(inputs, {
          target: invalidTarget,
          fetchImpl: async () => {
            calls += 1;
          },
        }),
      ),
      /Report:/,
    );
    assert.equal(calls, 0);
  }
});

test("exactly one FULL mapping is required", async (t) => {
  const inputs = await createInputs(t);

  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, {
        target: { ...target, testCaseKey: "WPB-T316" },
      }),
    ),
    /not fully automated/,
  );
  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, {
        target: { ...target, testCaseKey: "WPB-T999" },
      }),
    ),
    /found 0/,
  );
  const duplicateMapping = await createMapping(t, (manifest) => {
    manifest.entries.push({ ...manifest.entries[0] });
  });
  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, { mappingPath: duplicateMapping }),
    ),
    /found 2/,
  );
});

test("JUnit report must exist, be fresh, and map to exactly one test result", async (t) => {
  const inputs = await createInputs(t);
  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, { junitReportPath: path.join(inputs.directory, "missing.xml") }),
    ),
    /JUnit report is missing/,
  );

  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, {
        now: () => new Date(inputs.now.getTime() + 2 * 60 * 60 * 1000),
      }),
    ),
    /JUnit report is stale/,
  );

  const nonmatchingInputs = await createInputs(t, {
    xml: junit(new Date(), {}).replace(title, "Different title"),
  });
  await assert.rejects(
    publishExistingZephyrExecution(options(nonmatchingInputs)),
    /Expected exactly one JUnit result/,
  );

  const duplicateInputs = await createInputs(t, {
    xml: junit(new Date()).replace(
      "</testsuite>",
      `<testcase name="WMPP Local Authority referral listing navigation › ${title}" classname="functional\\bdd-generated\\wmpp-la-referral-listing.feature.spec.js"/></testsuite>`,
    ),
  });
  await assert.rejects(
    publishExistingZephyrExecution(options(duplicateInputs)),
    /Expected exactly one JUnit result/,
  );

  const keyedInputs = await createInputs(t, {
    xml: junit(new Date(), { key: "WPB-T316" }),
  });
  await assert.rejects(
    publishExistingZephyrExecution(options(keyedInputs)),
    /contains a Zephyr key other than WPB-T315/,
  );

  const skippedInputs = await createInputs(t, {
    xml: junit(new Date(), { status: "Skipped" }),
  });
  await assert.rejects(
    publishExistingZephyrExecution(options(skippedInputs)),
    /Skipped JUnit result .* cannot be published/,
  );
});

test("a fresh unrelated JUnit suite cannot make the mapped test result appear fresh", async (t) => {
  const now = new Date();
  const staleTimestamp = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const staleMappedSuite = junit(staleTimestamp);
  const freshUnrelatedSuite = junit(now).replace(title, "Unrelated test");
  const staleSuiteBody = staleMappedSuite.match(/<testsuites>([\s\S]*?)<\/testsuites>/)[1];
  const freshSuiteBody = freshUnrelatedSuite.match(/<testsuites>([\s\S]*?)<\/testsuites>/)[1];
  const xml = `<?xml version="1.0" encoding="UTF-8"?><testsuites>${staleSuiteBody}${freshSuiteBody}</testsuites>`;
  const inputs = await createInputs(t, { xml, reportTimestamp: now });

  await assert.rejects(
    publishExistingZephyrExecution(options(inputs)),
    /JUnit report is stale or its matching suite timestamp/,
  );
});

test("explicit mapping selects the exact execution despite other cycle records", async (t) => {
  const inputs = await createInputs(t);
  const olderExecution = { ...existingExecution, id: 4437127243, key: "WPB-E15853" };
  const { fetchImpl, requests } = mockApi({ executions: [olderExecution, existingExecution] });
  const result = await publishExistingZephyrExecution(
    options(inputs, {
      environment: liveEnv(),
      fetchImpl,
    }),
  );

  assert.equal(result.mode, "updated-existing-execution");
  assert.equal(result.report.outcome, "updated-existing-execution");
  assert.deepEqual(result.report.existingExecution, {
    id: existingExecution.id,
    key: existingExecution.key,
    statusBefore: "Not Executed",
  });
  assert.equal(result.report.update.httpStatus, 200);
  assert.equal(result.report.update.responseAccepted, true);
  assert.equal(result.report.update.existingExecutionUpdated, true);
  assert.equal(result.report.postUpdateVerification.passed, true);
  assert.equal(result.report.postUpdateVerification.executionId, existingExecution.id);
  assert.equal(result.report.postUpdateVerification.executionKey, existingExecution.key);
  assert.equal(result.report.postUpdateVerification.projectKey, target.projectKey);
  assert.equal(result.report.postUpdateVerification.cycleKey, target.cycleKey);
  assert.equal(result.report.postUpdateVerification.testCaseKey, target.testCaseKey);
  assert.ok(requests.some(({ url }) => url.pathname.endsWith("/testcycles/WPB-R61")));
  assert.deepEqual(result.report.mapping.explicitExecution, {
    cycleKey: "WPB-R61",
    executionKey: "WPB-E15862",
    executionId: 4468638357,
  });
  assert.equal(requests.some(({ url }) => url.pathname.endsWith("/testexecutions")), false);
  assert.equal(
    requests.filter(({ url, options: requestOptions }) =>
      requestOptions.method === "GET" && url.pathname.endsWith(`/testexecutions/${existingExecution.id}`)
    ).length,
    3,
  );
  assert.equal(
    requests.filter(({ options: requestOptions }) => requestOptions.method === "PUT").length,
    1,
  );
  assert.equal(
    requests.some(({ options: requestOptions }) => requestOptions.method === "POST"),
    false,
  );
  const update = requests.find(({ options: requestOptions }) => requestOptions.method === "PUT");
  assert.equal(update.url.pathname, `/v2/testexecutions/${existingExecution.id}`);
  assert.deepEqual(JSON.parse(update.options.body), { statusName: "Pass" });
  assert.doesNotMatch(JSON.stringify(result.report), /test-only-zephyr-token/);
  const savedReport = JSON.parse(await readFile(result.reportPath, "utf8"));
  assert.equal(savedReport.existingExecution.id, existingExecution.id);
  assert.equal(savedReport.existingExecution.key, existingExecution.key);
  assert.equal(savedReport.update.httpStatus, 200);
  assert.deepEqual(savedReport.postUpdateVerification, result.report.postUpdateVerification);
});

test("an explicit execution must match its ID, key, project, cycle, and case", async (t) => {
  const inputs = await createInputs(t);
  const cases = [
    { executionBefore: { ...existingExecution, id: 4437127243 } },
    { executionBefore: { ...existingExecution, key: "WPB-E15853" } },
    {
      executionBefore: {
        ...existingExecution,
        project: { id: 9999, self: `${baseUrl}/projects/9999` },
      },
    },
    {
      executionBefore: {
        ...existingExecution,
        testCycle: { id: 9999, self: `${baseUrl}/testcycles/9999` },
      },
    },
    {
      executionBefore: {
        ...existingExecution,
        testCase: { self: `${baseUrl}/testcases/WPB-T316/versions/1` },
      },
    },
    { executionResponseStatus: 404 },
  ];
  for (const apiOptions of cases) {
    const { fetchImpl, requests } = mockApi(apiOptions);
    await assert.rejects(
      publishExistingZephyrExecution(options(inputs, { environment: liveEnv(), fetchImpl })),
      /explicitly mapped execution ID and key|does not match the selected project, cycle, and case|HTTP 404/,
    );
    assert.equal(requests.some(({ options: request }) => request.method !== "GET"), false);
  }
});

test("invalid or duplicate explicit execution mappings fail before API requests", async (t) => {
  const inputs = await createInputs(t);
  for (const mutate of [
    (targets) => { targets[0].executionId = "4468638357"; },
    (targets) => { delete targets[0].executionId; },
    (targets) => { targets[0].executionId = 0; },
    (targets) => { targets[0].executionKey = "OTHER-E15862"; },
    (targets) => { targets.push({ ...targets[0], executionKey: "WPB-E15853", executionId: 4437127243 }); },
    (targets) => { targets.push({ ...targets[0], cycleKey: "WPB-R62", executionKey: "WPB-E15853" }); },
  ]) {
    const invalidMapping = await createMapping(t, (manifest) => {
      mutate(manifest.entries[0].executionMapping.zephyrExecutions);
    });
    await assert.rejects(
      publishExistingZephyrExecution(options(inputs, {
        mappingPath: invalidMapping,
        environment: liveEnv(),
      })),
      /zephyrExecutions/,
    );
  }
});

test("unmapped cycles still use the unique-execution lookup", async (t) => {
  const inputs = await createInputs(t);
  const unpinnedMapping = await createMapping(t, (manifest) => {
    manifest.entries[0].executionMapping.zephyrExecutions[0].cycleKey = "WPB-R62";
  });
  const { fetchImpl, requests } = mockApi();
  const result = await publishExistingZephyrExecution(options(inputs, {
    environment: liveEnv(),
    fetchImpl,
    mappingPath: unpinnedMapping,
  }));
  const executionList = requests.find(({ url }) => url.pathname.endsWith("/testexecutions"));
  assert.equal(result.report.mapping.explicitExecution, null);
  assert.equal(executionList.url.searchParams.get("projectKey"), target.projectKey);
  assert.equal(executionList.url.searchParams.get("testCycle"), target.cycleKey);
  assert.equal(executionList.url.searchParams.get("testCase"), target.testCaseKey);
  assert.equal(result.report.existingExecution.id, existingExecution.id);
});

test("zero and multiple existing executions block before PUT", async (t) => {
  const inputs = await createInputs(t);
  const unpinnedMapping = await createMapping(t, (manifest) => {
    delete manifest.entries[0].executionMapping.zephyrExecutions;
  });
  for (const executions of [[], [existingExecution, existingExecution]]) {
    const { fetchImpl, requests } = mockApi({ executions });
    await assert.rejects(
      publishExistingZephyrExecution(
        options(inputs, { environment: liveEnv(), fetchImpl, mappingPath: unpinnedMapping }),
      ),
      /Expected exactly one existing execution/,
    );
    assert.equal(
      requests.some(({ options: requestOptions }) => requestOptions.method === "PUT"),
      false,
    );
  }
});

test("wrong project, cycle, or case identifiers block before PUT", async (t) => {
  const inputs = await createInputs(t);
  const unpinnedMapping = await createMapping(t, (manifest) => {
    delete manifest.entries[0].executionMapping.zephyrExecutions;
  });
  const wrongCases = [
    {
      cycleResponse: { ...cycle, key: "WPB-R62" },
      expected: /does not match the explicitly selected project and cycle/,
    },
    {
      projectResponse: { ...project, key: "OTHER" },
      expected: /different project/,
    },
    {
      executions: [{
        ...existingExecution,
        testCase: { self: `${baseUrl}/testcases/WPB-T316/versions/1` },
      }],
      expected: /does not match the selected project, cycle, and case/,
    },
    {
      executions: [{
        ...existingExecution,
        testCycle: {
          id: cycle.id + 1,
          self: `${baseUrl}/testcycles/${cycle.id + 1}`,
        },
      }],
      expected: /does not match the selected project, cycle, and case/,
    },
    {
      executions: [{
        ...existingExecution,
        project: {
          id: project.id + 1,
          self: `${baseUrl}/projects/${project.id + 1}`,
        },
      }],
      expected: /does not match the selected project, cycle, and case/,
    },
  ];

  for (const wrongCase of wrongCases) {
    const { expected, ...apiOptions } = wrongCase;
    const { fetchImpl, requests } = mockApi(apiOptions);
    await assert.rejects(
      publishExistingZephyrExecution(
        options(inputs, { environment: liveEnv(), fetchImpl, mappingPath: unpinnedMapping }),
      ),
      expected,
    );
    assert.equal(
      requests.some(({ options: requestOptions }) => requestOptions.method === "PUT"),
      false,
    );
  }
});

test("PUT errors do not trigger POST or retry", async (t) => {
  const inputs = await createInputs(t);
  const { fetchImpl, requests } = mockApi({
    updateResponse: response(403, { message: "private response body" }),
  });
  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, { environment: liveEnv(), fetchImpl }),
    ),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.doesNotMatch(error.message, /private response body|test-only-zephyr-token/);
      return true;
    },
  );
  assert.equal(
    requests.filter(({ options: requestOptions }) => requestOptions.method === "PUT").length,
    1,
  );
  assert.equal(
    requests.some(({ options: requestOptions }) => requestOptions.method === "POST"),
    false,
  );
});

test("failed post-update verification is reported and never retried", async (t) => {
  const inputs = await createInputs(t);
  const wrongPostExecution = {
    ...existingExecution,
    testCase: { self: `${baseUrl}/testcases/WPB-T316/versions/1` },
  };
  const { fetchImpl, requests } = mockApi({ postExecution: wrongPostExecution });
  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, { environment: liveEnv(), fetchImpl }),
    ),
    /read-only verification failed; do not retry/,
  );
  assert.equal(
    requests.filter(({ options: requestOptions }) => requestOptions.method === "PUT").length,
    1,
  );
  assert.equal(
    requests.some(({ options: requestOptions }) => requestOptions.method === "POST"),
    false,
  );
});

test("a post-update status mismatch is not retried or converted into a create", async (t) => {
  const inputs = await createInputs(t);
  const { fetchImpl, requests } = mockApi({
    afterStatus: { id: 6417875, name: "Fail" },
  });
  await assert.rejects(
    publishExistingZephyrExecution(
      options(inputs, { environment: liveEnv(), fetchImpl }),
    ),
    /has status "Fail" instead of "Pass"; do not retry/,
  );
  assert.equal(
    requests.filter(({ options: requestOptions }) => requestOptions.method === "PUT").length,
    1,
  );
  assert.equal(
    requests.some(({ options: requestOptions }) => requestOptions.method === "POST"),
    false,
  );
});

test("compatibility command stays pinned to WPB-R61 and WPB-T315", async (t) => {
  const inputs = await createInputs(t);
  const result = await publishWpbT315Execution({
    ...options(inputs, { environment: { ZEPHYR_DRY_RUN: "true" } }),
  });
  assert.deepEqual(result.report.target, target);
  await assert.rejects(
    publishWpbT315Execution({
      ...options(inputs, {
        environment: { ZEPHYR_DRY_RUN: "true", ZEPHYR_TEST_CYCLE_KEY: "WPB-R62" },
      }),
    }),
    /ZEPHYR_TEST_CYCLE_KEY must be WPB-R61/,
  );
});
