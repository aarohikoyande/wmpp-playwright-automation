import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import credentialReader from "../../src/helpers/WmppCredentialReader.js";

const { WmppCredentialReader } = credentialReader;
const roleVariables = {
  LA: ["WMPP_LA_USERNAME", "WMPP_LA_PASSWORD"],
  PROVIDER_ADMIN: [
    "WMPP_PROVIDER_ADMIN_USERNAME",
    "WMPP_PROVIDER_ADMIN_PASSWORD",
  ],
  OFFER_MANAGER: [
    "WMPP_OFFER_MANAGER_USERNAME",
    "WMPP_OFFER_MANAGER_PASSWORD",
  ],
  QA: ["WMPP_QA_USERNAME", "WMPP_QA_PASSWORD"],
};
const originalEnvironment = new Map(
  Object.values(roleVariables)
    .flat()
    .map((name) => [name, process.env[name]]),
);

afterEach(() => {
  for (const [name, originalValue] of originalEnvironment) {
    if (originalValue === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = originalValue;
    }
  }
});

describe("WMPP role credentials", () => {
  it("reads each role from its independent environment variables", () => {
    for (const [role, [usernameVariable, passwordVariable]] of Object.entries(
      roleVariables,
    )) {
      process.env[usernameVariable] = `test-${role.toLowerCase()}-username`;
      process.env[passwordVariable] = `test-${role.toLowerCase()}-password`;
    }

    for (const [role, [usernameVariable, passwordVariable]] of Object.entries(
      roleVariables,
    )) {
      assert.deepEqual(WmppCredentialReader.getCredentials(role), {
        username: process.env[usernameVariable],
        password: process.env[passwordVariable],
      });
    }
  });

  it("reports missing variable names without including configured values", () => {
    const sentinel = "unit-test-only-not-a-real-secret";
    process.env.WMPP_LA_USERNAME = "";
    process.env.WMPP_LA_PASSWORD = sentinel;

    assert.throws(
      () => WmppCredentialReader.getCredentials("LA"),
      (error) => {
        assert.match(error.message, /WMPP_LA_USERNAME/);
        assert.doesNotMatch(error.message, new RegExp(sentinel));
        return true;
      },
    );
  });

  it("does not require credentials for roles other than the requested role", () => {
    process.env.WMPP_LA_USERNAME = "test-la-username";
    process.env.WMPP_LA_PASSWORD = "test-la-password";
    delete process.env.WMPP_QA_USERNAME;
    delete process.env.WMPP_QA_PASSWORD;

    assert.deepEqual(WmppCredentialReader.getCredentials("LA"), {
      username: "test-la-username",
      password: "test-la-password",
    });
  });

  it("rejects unsupported roles without echoing the supplied value", () => {
    assert.throws(
      () => WmppCredentialReader.getCredentials("not-a-supported-role"),
      /Supported roles: LA, PROVIDER_ADMIN, OFFER_MANAGER, QA/,
    );
  });
});
