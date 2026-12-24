import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { assertAuthenticationTarget, assertPublicDemoInputs, isPublicDemoUrl } =
  require("../../src/helpers/AuthenticationSafety.js");

const demoUrl = "https://the-internet.herokuapp.com/login";
const target = {
  configuredUrl: demoUrl,
  currentUrl: demoUrl,
  formAction: "/authenticate",
  buttonAction: "/authenticate",
};
const published = {
  publishedUsername: "public-user",
  publishedPassword: "public-password",
};

test("accepts only published demo credentials or fixed synthetic negative inputs", () => {
  assert.doesNotThrow(() => assertAuthenticationTarget(target));
  assertPublicDemoInputs({ ...published, username: "public-user", password: "public-password" });
  assertPublicDemoInputs({ ...published, username: "invalid-user", password: "invalid-password", synthetic: true });
  assertPublicDemoInputs({ ...published, username: "", password: "", synthetic: true });
  for (const inputs of [
    { username: "private-user", password: "public-password" },
    { username: "public-user", password: "private-password" },
    { username: "invalid-user", password: "invalid-password" },
    { username: "private-user", password: "invalid-password", synthetic: true },
  ]) {
    assert.throws(() => assertPublicDemoInputs({ ...published, ...inputs }), (error) =>
      !error.message.includes("private-user") &&
      !error.message.includes("private-password") &&
      /credentials were not entered/.test(error.message));
  }
  assert.throws(() => assertPublicDemoInputs({
    ...published, publishedPassword: "", username: "public-user", password: "public-password",
  }), /could not be verified/);
});

test("blocks redirects, cross-origin submissions, and insecure demo origins", () => {
  assert.throws(() => assertAuthenticationTarget({ ...target, currentUrl: "https://other.invalid/login" }), /left the configured origin/);
  assert.throws(() => assertAuthenticationTarget({ ...target, formAction: "https://other.invalid/submit" }), /different origin/);
  assert.throws(() => assertAuthenticationTarget({ ...target, buttonAction: "https://other.invalid/submit" }), /different origin/);
  assert.throws(() => assertAuthenticationTarget({ ...target, configuredUrl: "http://the-internet.herokuapp.com" }), /HTTPS origin/);
  assert.throws(() => assertAuthenticationTarget({ ...target, configuredUrl: "https://user:password@example.invalid" }), /without embedded credentials/);
});

test("blocks non-demo authentication targets and recognizes the public host", () => {
  assert.throws(() => assertAuthenticationTarget({
    configuredUrl: "http://127.0.0.1:1234",
    currentUrl: "http://127.0.0.1:1234/login",
    formAction: "/authenticate",
    buttonAction: "/authenticate",
  }), /non-demo authentication hosts is disabled/);
  assert.equal(isPublicDemoUrl(demoUrl), true);
  assert.equal(isPublicDemoUrl("https://the-internet.herokuapp.com./login"), true);
  assert.equal(isPublicDemoUrl("http://127.0.0.1:1234/login"), false);
  assert.throws(() => assertAuthenticationTarget({
    configuredUrl: "https://app.example.invalid",
    currentUrl: "https://login.example.invalid/login",
    formAction: "https://login.example.invalid/submit",
    buttonAction: "https://login.example.invalid/submit",
  }), /non-demo authentication hosts is disabled/);
});
