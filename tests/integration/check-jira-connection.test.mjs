import assert from "node:assert/strict";
import test from "node:test";
import { JiraCloudClient } from "../../src/integrations/jira/JiraCloudClient.js";
import {
  checkJiraConnection,
  formatConnectionResult,
} from "../../scripts/check-jira-connection.mjs";

const clientConfig = {
  baseUrl: "https://example.atlassian.net",
  email: "jira-user@example.invalid",
  apiToken: "fake-api-token-never-used",
  projectKey: "WMPP",
};

function createMockResponse(status) {
  return { status };
}

test("read-only check uses the configured project key on HTTP 200", async () => {
  const requests = [];
  const client = new JiraCloudClient({
    ...clientConfig,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return createMockResponse(200);
    },
  });

  const result = await client.checkProjectAccess();

  assert.deepEqual(result, {
    authenticated: true,
    projectAccessible: true,
    status: 200,
    error: null,
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://example.atlassian.net/rest/api/3/project/WMPP");
  assert.equal(requests[0].options.method, "GET");
  assert.equal(requests[0].options.body, undefined);
  assert.equal(requests[0].options.redirect, "error");
});

test("connection check accepts the configured project key", async () => {
  const environment = { JIRA_PROJECT_KEY: "WMPP" };
  const result = await checkJiraConnection(environment, (receivedEnvironment) => {
    assert.equal(receivedEnvironment, environment);
    return {
      checkProjectAccess: async () => ({
        authenticated: true,
        projectAccessible: true,
        status: 200,
        error: null,
      }),
    };
  });

  assert.equal(result.projectAccessible, true);
});

test("read-only check reports invalid credentials on HTTP 401", async () => {
  const client = new JiraCloudClient({
    ...clientConfig,
    fetchImpl: async () => createMockResponse(401),
  });

  const result = await client.checkProjectAccess();

  assert.deepEqual(result, {
    authenticated: false,
    projectAccessible: false,
    status: 401,
    error: "Jira rejected the configured credentials.",
  });
});

test("read-only check distinguishes valid authentication from insufficient project permission", async () => {
  const client = new JiraCloudClient({
    ...clientConfig,
    fetchImpl: async () => createMockResponse(403),
  });

  const result = await client.checkProjectAccess();

  assert.deepEqual(result, {
    authenticated: true,
    projectAccessible: false,
    status: 403,
    error: "Jira authenticated the request but denied access to project WMPP.",
  });
});

test("read-only check explains that a 404 may indicate a missing or hidden project", async () => {
  const client = new JiraCloudClient({
    ...clientConfig,
    fetchImpl: async () => createMockResponse(404),
  });

  const result = await client.checkProjectAccess();

  assert.deepEqual(result, {
    authenticated: true,
    projectAccessible: false,
    status: 404,
    error: "Project WMPP was not found or is hidden by project permissions.",
  });
});

test("connection output contains only status fields and a sanitised error", () => {
  const result = formatConnectionResult({
    authenticated: false,
    projectAccessible: false,
    status: 401,
    error: "Jira rejected the configured credentials.",
  }, {
    JIRA_PROJECT_KEY: "WMPP",
    JIRA_EMAIL: "private-user@example.invalid",
    JIRA_API_TOKEN: "private-token-value",
  });

  assert.equal(
    result,
    "Authentication: failed\nProject WMPP: inaccessible\nHTTP status code: 401\nError: Jira rejected the configured credentials.\n",
  );
  assert.ok(!result.includes("private-user@example.invalid"));
  assert.ok(!result.includes("private-token-value"));
});
