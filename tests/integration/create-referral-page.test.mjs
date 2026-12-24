import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { CreateReferralPage } = require("../../src/pages/CreateReferralPage.js");

test("referral actions remain blocked until their UI evidence is verified", () => {
  const referralPage = new CreateReferralPage({});

  assert.throws(
    () => referralPage.clickNewReferral(),
    /WPB-T379 blocked: verified WMPP UI evidence is required for Placement Details/,
  );
  assert.throws(
    () => referralPage.submitReferral(),
    /WPB-T379 blocked: verified WMPP UI evidence is required for Referral Submission/,
  );
});
