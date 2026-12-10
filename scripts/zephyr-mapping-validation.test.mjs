import assert from "node:assert/strict";
import test from "node:test";
import { validateMappingManifest } from "./validate-zephyr-mapping.mjs";

function fixture() {
  const entry = {
    zephyrKey: "WPB-T315",
    internalScenarioId: "WMPP-LA-REF-001",
    workbookScenario: "01_Referral_Listing_LA",
    workbookObjective: "Objective",
    coverageClassification: "PARTIAL",
    executionMapping: null,
    candidates: [{ spec: "tests/example.spec.js", testTitle: "Example test" }],
    missingCoverage: "Some assertions are missing.",
    recommendation: "Add the missing assertions.",
  };
  return {
    manifest: { projectKey: "WPB", entries: [entry] },
    options: {
      approvedKeys: new Set(["WPB-T315"]),
      workbookRecords: [{ scenario: "01_Referral_Listing_LA", objective: "Objective" }],
      dryRun: true,
      readSpec: async () => 'test("Example test", () => {});',
    },
  };
}

test("validates partial candidates without treating them as execution mappings", async () => {
  const { manifest, options } = fixture();
  const report = await validateMappingManifest(manifest, options);

  assert.equal(report.valid, true);
  assert.equal(report.publishableExecutionMappingCount, 0);
  assert.equal(report.entries[0].mappingValidationStatus, "VALID_CANDIDATE_ONLY");
  assert.equal(report.entries[0].executionMapping, null);
});

test("rejects Zephyr keys outside the approved key list", async () => {
  const { manifest, options } = fixture();
  manifest.entries[0].zephyrKey = "WPB-T999";

  const report = await validateMappingManifest(manifest, options);

  assert.equal(report.valid, false);
  assert.match(report.entries[0].validationErrors.join(" "), /Unapproved Zephyr key/);
});

test("rejects an incorrect workbook scenario reference and candidate title", async () => {
  const { manifest, options } = fixture();
  manifest.entries[0].workbookObjective = "Wrong objective";
  manifest.entries[0].candidates[0].testTitle = "Missing test";

  const report = await validateMappingManifest(manifest, options);

  assert.equal(report.valid, false);
  assert.equal(report.entries[0].validationErrors.length, 2);
});

test("blocks validation unless dry-run is true", async () => {
  const { manifest, options } = fixture();
  options.dryRun = false;

  const report = await validateMappingManifest(manifest, options);

  assert.equal(report.valid, false);
  assert.match(report.errors.join(" "), /ZEPHYR_DRY_RUN must be true/);
});

test("requires explicit shared-coverage justification for a test mapped to multiple keys", async () => {
  const { manifest, options } = fixture();
  const first = manifest.entries[0];
  first.coverageClassification = "FULL";
  first.candidates = [];
  first.executionMapping = { spec: "tests/example.spec.js", testTitle: "Example test" };
  const second = {
    ...first,
    zephyrKey: "WPB-T316",
    internalScenarioId: "WMPP-LA-REF-002",
    workbookScenario: "02_Referral_Listing_LA",
    executionMapping: { ...first.executionMapping },
  };
  manifest.entries.push(second);
  options.approvedKeys = new Set(["WPB-T315", "WPB-T316"]);
  options.workbookRecords.push({
    scenario: "02_Referral_Listing_LA",
    objective: "Objective",
  });

  const report = await validateMappingManifest(manifest, options);

  assert.equal(report.valid, false);
  assert.match(report.errors.join(" "), /multiple Zephyr keys without a shared-coverage justification/);
});
