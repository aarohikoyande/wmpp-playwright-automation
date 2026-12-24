import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import JiraReporter, {
  buildFailureRecord,
} from "../../src/reporting/JiraReporter.js";
import {
  JiraCloudClient,
  buildIssueFields,
  isDryRun,
  redactSecrets,
  stableAutomationIdentifier,
} from "../../src/integrations/jira/JiraCloudClient.js";

const baseConfig = {
  baseUrl: "https://example.atlassian.net",
  email: "jira-user@example.invalid",
  apiToken: "test-token-not-a-real-credential",
  projectKey: "WMPP",
};

function failureRecord(overrides = {}) {
  return {
    automationId: "playwright-auto-0123456789abcdef01234567",
    title: "validates a page",
    browser: "chromium",
    environment: "testing",
    errorMessage: "Expected page heading to be visible.",
    stackTrace: "Error: expected visible\n    at test.js:12:3",
    screenshotPath: "test-results/run/failure.png",
    ...overrides,
  };
}

function mockResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test("automation identifier is stable for the same file and title path", () => {
  const first = stableAutomationIdentifier({
    file: "tests\\functional\\sample.spec.js",
    titlePath: ["Suite", "scenario"],
  });
  const second = stableAutomationIdentifier({
    file: "tests/functional/sample.spec.js",
    titlePath: ["Suite", "scenario"],
  });
  const changed = stableAutomationIdentifier({
    file: "tests/functional/sample.spec.js",
    titlePath: ["Suite", "renamed scenario"],
  });

  assert.equal(first, second);
  assert.notEqual(first, changed);
  assert.match(first, /^playwright-auto-[a-f0-9]{24}$/);
});

test("Jira issues include failure context and a stable duplicate label", () => {
  const failure = failureRecord();
  const fields = buildIssueFields(failure, "WMPP");
  const descriptionText = fields.description.content[0].content[0].text;

  assert.equal(fields.project.key, "WMPP");
  assert.equal(fields.issuetype.name, "Bug");
  assert.deepEqual(fields.labels, [failure.automationId]);
  assert.match(fields.summary, /validates a page/);
  for (const value of [
    failure.title,
    failure.browser,
    failure.environment,
    failure.errorMessage,
    failure.stackTrace,
    failure.screenshotPath,
  ]) {
    assert.ok(descriptionText.includes(value));
  }
});

test("DRY_RUN defaults to true and accepts only explicit boolean strings", () => {
  assert.equal(isDryRun(undefined), true);
  assert.equal(isDryRun("true"), true);
  assert.equal(isDryRun("false"), false);
  assert.throws(() => isDryRun("yes"), /JIRA_DRY_RUN/);
});

test("dry-run reporter writes captured failures without creating a Jira client", async () => {
  const outputFolder = await mkdtemp(path.join(os.tmpdir(), "jira-reporter-test-"));
  let clientFactoryCalls = 0;
  const reporter = new JiraReporter({
    outputFolder,
    runId: "dry-run-test",
    dryRun: true,
    clientFactory: () => {
      clientFactoryCalls += 1;
      throw new Error("Jira client must not be constructed in dry-run mode.");
    },
  });
  const testInfo = {
    title: "does not submit credentials",
    titlePath: () => ["chromium", "Suite", "does not submit credentials"],
    location: { file: "tests/sample.spec.js" },
    parent: {
      project: () => ({ name: "chromium", use: { browserName: "chromium" } }),
    },
    results: [{
      errors: [{ message: "assertion failed", stack: "Error: assertion failed" }],
      attachments: [{
        name: "screenshot",
        contentType: "image/png",
        path: "test-results/sample.png",
      }],
    }],
    outcome: () => "unexpected",
  };
  reporter.onBegin({}, { allTests: () => [testInfo] });

  try {
    await reporter.onEnd();
    const report = JSON.parse(
      await readFile(path.join(outputFolder, "dry-run-test-failures.json"), "utf8"),
    );
    assert.equal(clientFactoryCalls, 0);
    assert.equal(report.dryRun, true);
    assert.equal(report.failures.length, 1);
    assert.equal(report.failures[0].title, "does not submit credentials");
    assert.equal(report.failures[0].browser, "chromium");
    assert.equal(report.failures[0].environment, "development");
    assert.equal(report.failures[0].screenshotPath, "test-results/sample.png");
  } finally {
    await rm(outputFolder, { recursive: true, force: true });
  }
});

test("duplicate detection queries Jira and skips issue creation when a match exists", async () => {
  const calls = [];
  const client = new JiraCloudClient({
    ...baseConfig,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return mockResponse({ issues: [{ key: "WMPP-42" }] });
    },
  });

  const result = await client.createIfNotDuplicate(failureRecord());

  assert.deepEqual(result, { status: "duplicate", issueKey: "WMPP-42" });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/rest\/api\/3\/search\/jql$/);
  assert.match(JSON.parse(calls[0].options.body).jql, /labels = "playwright-auto-/);
  assert.equal(calls[0].options.method, "POST");
});

test("Jira issue is created only after mocked duplicate search returns no match", async () => {
  const calls = [];
  const client = new JiraCloudClient({
    ...baseConfig,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return calls.length === 1
        ? mockResponse({ issues: [] })
        : mockResponse({ key: "WMPP-43" }, 201);
    },
  });

  const result = await client.createIfNotDuplicate(failureRecord());

  assert.deepEqual(result, { status: "created", issueKey: "WMPP-43" });
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /\/rest\/api\/3\/issue$/);
  const body = JSON.parse(calls[1].options.body);
  assert.equal(body.fields.project.key, "WMPP");
  assert.deepEqual(body.fields.labels, [failureRecord().automationId]);
});

test("failure data redacts configured credential values", () => {
  const secretEnvironment = {
    JIRA_API_TOKEN: "fake-api-token-value",
    WMPP_LA_PASSWORD: "fake-wmpp-password",
    JIRA_EMAIL: "jira-user@example.invalid",
  };
  const input = `Token=fake-api-token-value; password=fake-wmpp-password; user=jira-user@example.invalid`;
  const result = redactSecrets(input, secretEnvironment);

  assert.equal(result, "Token=[REDACTED]; password=[REDACTED]; user=[REDACTED]");
  assert.ok(!result.includes(secretEnvironment.JIRA_API_TOKEN));
  assert.ok(!result.includes(secretEnvironment.WMPP_LA_PASSWORD));
  assert.ok(!result.includes(secretEnvironment.JIRA_EMAIL));
});

test("Jira API errors omit response bodies and credentials", async () => {
  const client = new JiraCloudClient({
    ...baseConfig,
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: "sensitive response content" }),
    }),
  });

  await assert.rejects(
    client.findDuplicate(failureRecord().automationId),
    (error) => {
      assert.equal(error.message, "Jira duplicate search failed with HTTP 401.");
      assert.ok(!error.message.includes(baseConfig.apiToken));
      return true;
    },
  );
});
