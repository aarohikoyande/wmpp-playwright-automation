import assert from "node:assert/strict";
import test from "node:test";
import { inspectCycle } from "../../src/integration/zephyr/inspect-zephyr-cycle.mjs";

const projectKey = "WPB";
const token = "unit-test-token";
const baseUrl = "https://api.zephyrscale.smartbear.com/v2";
const cycle = {
  id: 123,
  key: "WPB-R123",
  name: "Cycle 123",
  project: { id: 456, self: "https://api.zephyrscale.smartbear.com/v2/projects/456" },
};

function manifest(entries = []) {
  return { projectKey, entries };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function cycleAndPages(pages) {
  return async (url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.pathname.endsWith("/testcycles/WPB-R123")) {
      return jsonResponse(cycle);
    }
    if (parsedUrl.pathname.endsWith("/testexecutions")) {
      const startAt = Number(parsedUrl.searchParams.get("startAt"));
      const page = pages.get(startAt);
      assert.ok(page, `Unexpected page at startAt=${startAt}`);
      return jsonResponse(page);
    }
    throw new Error("Unexpected request URL.");
  };
}

function pageWithExecutions(executions) {
  return cycleAndPages(new Map([
    [0, {
      startAt: 0,
      maxResults: 10,
      total: executions.length,
      isLast: true,
      values: executions,
    }],
  ]));
}

async function inspectSingleExecution(testCase, fetchImpl = pageWithExecutions([
  { testCase },
])) {
  return inspectCycle({
    cycleIdentifier: "WPB-R123",
    baseUrl,
    token,
    projectKey,
    manifest: manifest([]),
    fetchImpl,
  });
}

test("extracts a testcase key directly from the execution record", async () => {
  const report = await inspectSingleExecution({ key: "WPB-T315" });

  assert.deepEqual(report.cases.map(({ testCaseKey }) => testCaseKey), [
    "WPB-T315",
  ]);
  assert.equal(report.membership.executionsMissingCaseKey, 0);
  assert.equal(report.membership.executionsWithInvalidCaseKey, 0);
});

test("extracts a testcase key from a valid Zephyr self-link", async () => {
  const report = await inspectSingleExecution({
    id: 10002,
    self: `${baseUrl}/testcases/WPB-T315/versions/1`,
  });

  assert.deepEqual(report.cases.map(({ testCaseKey }) => testCaseKey), [
    "WPB-T315",
  ]);
  assert.equal(report.membership.executionsMissingCaseKey, 0);
  assert.equal(report.membership.executionsWithInvalidCaseKey, 0);
});

test("rejects an external-origin testcase self-link without following it", async () => {
  const requestedUrls = [];
  const fetchImpl = async (url) => {
    requestedUrls.push(new URL(url).pathname);
    if (new URL(url).pathname.endsWith("/testcycles/WPB-R123")) {
      return jsonResponse(cycle);
    }
    return jsonResponse({
      startAt: 0,
      maxResults: 10,
      total: 1,
      isLast: true,
      values: [{
        testCase: {
          self: "https://other.example/v2/testcases/WPB-T315/versions/1",
        },
      }],
    });
  };
  const report = await inspectSingleExecution(
    { self: "https://other.example/v2/testcases/WPB-T315/versions/1" },
    fetchImpl,
  );

  assert.deepEqual(report.cases, []);
  assert.equal(report.membership.executionsWithInvalidCaseKey, 1);
  assert.equal(requestedUrls.length, 2);
});

test("rejects malformed testcase self-links", async () => {
  const report = await inspectSingleExecution({ self: "not a URL" });

  assert.deepEqual(report.cases, []);
  assert.equal(report.membership.executionsWithInvalidCaseKey, 1);
  assert.equal(report.membership.executionsMissingCaseKey, 0);
});

test("retrieves all pages and deduplicates case keys across executions", async () => {
  const requestedPages = [];
  const fetchImpl = async (url, options) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.pathname.endsWith("/testcycles/WPB-R123")) {
      return jsonResponse(cycle);
    }
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(parsedUrl.searchParams.get("projectKey"), projectKey);
    assert.equal(parsedUrl.searchParams.get("testCycle"), "WPB-R123");
    const startAt = Number(parsedUrl.searchParams.get("startAt"));
    requestedPages.push(startAt);
    if (startAt === 0) {
      return jsonResponse({
        startAt: 0,
        maxResults: 2,
        total: 4,
        isLast: false,
        values: [
          { key: "WPB-E1", id: 101, testExecutionStatus: { name: "Pass" }, testCase: { key: "WPB-T315" } },
          { testCase: { key: "WPB-T316" } },
        ],
      });
    }
    return jsonResponse({
      startAt: 2,
      maxResults: 2,
      total: 4,
      isLast: true,
      values: [
        { key: "WPB-E2", id: 102, testCase: { key: "WPB-T315" } },
        { testCase: { key: "WPB-T317" } },
      ],
    });
  };
  const report = await inspectCycle({
    cycleIdentifier: "WPB-R123",
    baseUrl,
    token,
    projectKey,
    manifest: manifest([
      {
        zephyrKey: "WPB-T315",
        coverageClassification: "FULL",
        internalScenarioId: "scenario-one",
      },
      {
        zephyrKey: "WPB-T316",
        coverageClassification: "PARTIAL",
        internalScenarioId: "scenario-two",
      },
      {
        zephyrKey: "WPB-T317",
        coverageClassification: "NOT AUTOMATED",
        internalScenarioId: "scenario-three",
      },
    ]),
    fetchImpl,
  });

  assert.deepEqual(requestedPages, [0, 2]);
  assert.deepEqual(report.cases.map(({ testCaseKey }) => testCaseKey), [
    "WPB-T315",
    "WPB-T316",
    "WPB-T317",
  ]);
  assert.deepEqual(report.membership.duplicateCaseKeys, [
    { key: "WPB-T315", executionRecordCount: 2 },
  ]);
  assert.deepEqual(report.cases[0].executions, [
    { key: "WPB-E1", id: 101, status: "Pass" },
    { key: "WPB-E2", id: 102, status: null },
  ]);
  assert.equal(report.summary.FULL, 1);
  assert.equal(report.summary.PARTIAL, 1);
  assert.equal(report.summary["NOT AUTOMATED"], 1);
  assert.equal(report.membership.executionRecordCount, 4);
  assert.equal(report.summary.observedTestCaseKeys, 3);
  assert.equal(report.membership.complete, false);
  assert.equal(report.membership.testCasesWithoutExecutionRecords, null);
});

test("classifies execution-backed keys absent from the manifest as unmapped", async () => {
  const report = await inspectCycle({
    cycleIdentifier: "WPB-R123",
    baseUrl,
    token,
    projectKey,
    manifest: manifest([]),
    fetchImpl: cycleAndPages(new Map([
      [0, {
        startAt: 0,
        maxResults: 10,
        total: 1,
        isLast: true,
        values: [{ testCase: { key: "WPB-T999" } }],
      }],
    ])),
  });

  assert.deepEqual(report.cases, [{
    testCaseKey: "WPB-T999",
    classification: "UNMAPPED",
    reason: "No manifest entry exists.",
    executions: [{ key: null, id: null, status: null }],
  }]);
  assert.equal(report.summary.UNMAPPED, 1);
});

test("does not expose response bodies, tokens, or authorization data on API errors", async () => {
  const secretBody = "sensitive response content";
  const fetchImpl = async () => jsonResponse({ message: secretBody }, 403);
  await assert.rejects(
    inspectCycle({
      cycleIdentifier: "WPB-R123",
      baseUrl,
      token,
      projectKey,
      manifest: manifest([]),
      fetchImpl,
    }),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.doesNotMatch(error.message, new RegExp(token));
      assert.doesNotMatch(error.message, new RegExp(secretBody));
      assert.doesNotMatch(error.message, /Authorization/i);
      return true;
    },
  );
});

test("reports empty execution results without claiming that the cycle is empty", async () => {
  const report = await inspectCycle({
    cycleIdentifier: "WPB-R123",
    baseUrl,
    token,
    projectKey,
    manifest: manifest([]),
    fetchImpl: cycleAndPages(new Map([
      [0, {
        startAt: 0,
        maxResults: 10,
        total: 0,
        isLast: true,
        values: [],
      }],
    ])),
  });

  assert.equal(report.membership.executionRecordCount, 0);
  assert.equal(report.summary.observedTestCaseKeys, 0);
  assert.equal(report.membership.complete, false);
  assert.equal(report.membership.testCasesWithoutExecutionRecords, null);
  assert.match(report.membership.warning, /unexecuted cycle members cannot be listed/);
});

test("validates a numeric cycle ID against the returned cycle", async () => {
  const fetchImpl = async (url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.pathname.endsWith("/testcycles/123")) {
      return jsonResponse(cycle);
    }
    return jsonResponse({
      startAt: 0,
      maxResults: 10,
      total: 0,
      isLast: true,
      values: [],
    });
  };
  const report = await inspectCycle({
    cycleIdentifier: "123",
    baseUrl,
    token,
    projectKey,
    manifest: manifest([]),
    fetchImpl,
  });
  assert.equal(report.cycle.id, 123);
  assert.equal(report.cycle.key, "WPB-R123");
});

test("rejects a cycle response that does not match the requested cycle key", async () => {
  const fetchImpl = async () => jsonResponse({ ...cycle, key: "WPB-R124" });
  await assert.rejects(
    inspectCycle({
      cycleIdentifier: "WPB-R123",
      baseUrl,
      token,
      projectKey,
      manifest: manifest([]),
      fetchImpl,
    }),
    /different cycle than the one requested/,
  );
});

test("rejects inconsistent pagination instead of returning partial membership", async () => {
  const fetchImpl = async (url) => {
    if (new URL(url).pathname.endsWith("/testcycles/WPB-R123")) {
      return jsonResponse(cycle);
    }
    return jsonResponse({
      startAt: 0,
      maxResults: 2,
      total: 3,
      isLast: true,
      values: [{ testCase: { key: "WPB-T315" } }],
    });
  };

  await assert.rejects(
    inspectCycle({
      cycleIdentifier: "WPB-R123",
      baseUrl,
      token,
      projectKey,
      manifest: manifest([]),
      fetchImpl,
    }),
    /before all reported records were retrieved/,
  );
});
