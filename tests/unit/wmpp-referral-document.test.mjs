import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  resolveApprovedSyntheticReferralDocumentPath,
} = require("../../src/helpers/WmppReferralDocument.js");

const expectedPath = path.resolve(
  "test-data/wmpp/wpb-t379-synthetic-referral.pdf",
);

test("resolves the configured WPB-T379 synthetic PDF path", async () => {
  assert.equal(await resolveApprovedSyntheticReferralDocumentPath(), expectedPath);
});

test("the configured PDF exists and is readable", async () => {
  const resolvedPath = await resolveApprovedSyntheticReferralDocumentPath();
  const contents = await readFile(resolvedPath);

  assert.ok(contents.length > 0);
  assert.equal(contents.subarray(0, 8).toString("ascii"), "%PDF-1.4");
});

test("reports a clear error when the configured PDF is missing", async () => {
  const rootDirectory = await mkdtemp(path.join(tmpdir(), "wpb-t379-document-"));

  try {
    await assert.rejects(
      resolveApprovedSyntheticReferralDocumentPath({ rootDirectory }),
      (error) => {
        assert.match(error.message, /Approved synthetic referral document was not found/);
        assert.ok(error.message.includes(expectedPath.split(path.sep).pop()));
        return true;
      },
    );
  } finally {
    await rm(rootDirectory, { recursive: true, force: true });
  }
});

test("resolving the upload fixture does not modify the PDF", async () => {
  const before = await readFile(expectedPath);
  const beforeHash = createHash("sha256").update(before).digest("hex");

  assert.equal(await resolveApprovedSyntheticReferralDocumentPath(), expectedPath);

  const after = await readFile(expectedPath);
  const afterHash = createHash("sha256").update(after).digest("hex");
  assert.equal(afterHash, beforeHash);
});
