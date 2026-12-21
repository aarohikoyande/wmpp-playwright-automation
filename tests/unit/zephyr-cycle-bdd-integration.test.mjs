import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDraftScenario,
  parseArguments,
  readCaseDetails,
  retrieveCycleCases,
  validateSelectedCases,
} from "../../scripts/zephyr-cycle-bdd-integration.mjs";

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

test("requires explicit cycle and case selection before execution", () => {
  assert.deepEqual(parseArguments(["inspect", "--cycle=WPB-R61"]), {
    command: "inspect",
    cycle: "WPB-R61",
    cases: [],
    execute: false,
    approveMutations: false,
  });
  assert.throws(() => parseArguments(["run", "--cycle", "WPB-R61", "--case", "WPB-T315"]), /--execute/);
  assert.throws(() => parseArguments(["run", "--case", "WPB-T315", "--execute"]), /explicit --cycle/);
  assert.throws(() => parseArguments(["inspect"]), /explicit --cycle/);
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
