import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import dotenv from "dotenv";
import { validateExecutionTargets } from "./zephyr-execution-targets.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST_PATH = path.join(
  REPO_ROOT,
  "test-data",
  "wmpp",
  "zephyr-playwright-mapping.json",
);
const WORKBOOK_PATH = path.join(
  REPO_ROOT,
  "test-data",
  "wmpp",
  "WMPP_LA_Test_Repository.xlsx",
);
const REPORT_PATH = path.join(REPO_ROOT, "reports", "zephyr", "mapping-validation.json");
const APPROVED_KEYS = new Set(
  Array.from({ length: 19 }, (_, index) => `WPB-T${315 + index}`),
);
const COVERAGE_CLASSIFICATIONS = new Set(["FULL", "PARTIAL", "NOT AUTOMATED"]);

function cellText(cell) {
  const value = cell?.text ?? cell?.value;
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
}

function normalizeText(value) {
  return String(value ?? "")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function readWorkbookRecords(workbookPath = WORKBOOK_PATH) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(workbookPath);
  const sheet = workbook.getWorksheet("Test Cases");
  if (!sheet) {
    throw new Error('The workbook has no "Test Cases" worksheet.');
  }

  const headers = new Map();
  sheet.getRow(1).eachCell((cell, columnNumber) => {
    headers.set(cellText(cell), columnNumber);
  });
  const requiredHeaders = ["Test Name", "Description", "Record Type"];
  const missingHeaders = requiredHeaders.filter((header) => !headers.has(header));
  if (missingHeaders.length) {
    throw new Error(`Workbook is missing required header(s): ${missingHeaders.join(", ")}.`);
  }

  const records = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1 || cellText(row.getCell(headers.get("Record Type"))) !== "actual_test") {
      return;
    }
    records.push({
      scenario: cellText(row.getCell(headers.get("Test Name"))),
      objective: cellText(row.getCell(headers.get("Description"))),
    });
  });
  return records;
}

function mappingFingerprint(mapping) {
  return `${String(mapping.spec ?? "").replace(/\\/g, "/").toLowerCase()}::${normalizeText(mapping.testTitle)}`;
}

function hasDeclaredTestTitle(source, title) {
  const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const singleQuoted = title.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const doubleQuoted = title.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const withoutBlockComments = source.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\r\n]/g, " "),
  );
  const declaration = new RegExp(
    `^\\s*test(?:\\.(?:only|skip|fixme|fail))?\\s*\\(\\s*(?:'${escapeRegex(singleQuoted)}'|"${escapeRegex(doubleQuoted)}")\\s*,`,
    "m",
  );
  return declaration.test(withoutBlockComments);
}

export async function validateMappingManifest(
  manifest,
  {
    workbookRecords,
    approvedKeys = APPROVED_KEYS,
    dryRun = true,
    readSpec = async () => "",
  },
) {
  const errors = [];
  const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
  if (manifest?.projectKey !== "WPB") {
    errors.push("Manifest projectKey must be WPB.");
  }
  if (dryRun !== true) {
    errors.push("ZEPHYR_DRY_RUN must be true; mapping validation is blocked.");
  }
  if (entries.length !== approvedKeys.size) {
    errors.push(`Expected ${approvedKeys.size} mapping entries; found ${entries.length}.`);
  }

  const keyCounts = new Map();
  const scenarioIdCounts = new Map();
  for (const entry of entries) {
    keyCounts.set(entry.zephyrKey, (keyCounts.get(entry.zephyrKey) ?? 0) + 1);
    scenarioIdCounts.set(
      entry.internalScenarioId,
      (scenarioIdCounts.get(entry.internalScenarioId) ?? 0) + 1,
    );
  }
  const presentKeys = new Set(entries.map((entry) => entry.zephyrKey));
  for (const key of approvedKeys) {
    if (!presentKeys.has(key)) {
      errors.push(`Approved Zephyr key ${key} is missing from the manifest.`);
    }
  }

  const executionMappings = new Map();
  const reportEntries = [];
  for (const entry of entries) {
    const entryErrors = [];
    if (!approvedKeys.has(entry.zephyrKey)) {
      entryErrors.push(`Unapproved Zephyr key: ${entry.zephyrKey}.`);
    }
    if (keyCounts.get(entry.zephyrKey) !== 1) {
      entryErrors.push(`Zephyr key ${entry.zephyrKey} must appear exactly once.`);
    }
    if (!entry.internalScenarioId || scenarioIdCounts.get(entry.internalScenarioId) !== 1) {
      entryErrors.push(`Internal scenario ID ${entry.internalScenarioId || "(blank)"} must be unique.`);
    }
    if (!COVERAGE_CLASSIFICATIONS.has(entry.coverageClassification)) {
      entryErrors.push(`Unsupported coverage classification for ${entry.zephyrKey}.`);
    }

    const workbookMatches = workbookRecords.filter((record) =>
      normalizeText(record.scenario) === normalizeText(entry.workbookScenario) &&
      normalizeText(record.objective) === normalizeText(entry.workbookObjective),
    );
    if (workbookMatches.length !== 1) {
      entryErrors.push(
        `Workbook scenario/objective for ${entry.zephyrKey} matched ${workbookMatches.length} logical records.`,
      );
    }

    const candidates = Array.isArray(entry.candidates) ? entry.candidates : [];
    for (const candidate of candidates) {
      const absoluteSpec = path.resolve(REPO_ROOT, candidate.spec || "");
      if (!absoluteSpec.startsWith(`${REPO_ROOT}${path.sep}`)) {
        entryErrors.push(`Candidate spec path is outside the repository for ${entry.zephyrKey}.`);
        continue;
      }
      let source;
      try {
        source = await readSpec(absoluteSpec);
      } catch {
        entryErrors.push(`Candidate spec is missing for ${entry.zephyrKey}: ${candidate.spec}.`);
        continue;
      }
      if (!candidate.testTitle || !source.includes(candidate.testTitle)) {
        entryErrors.push(`Candidate test title was not found for ${entry.zephyrKey}: ${candidate.testTitle || "(blank)"}.`);
      }
    }

    if (entry.coverageClassification === "FULL" && !entry.executionMapping) {
      entryErrors.push(`FULL case ${entry.zephyrKey} requires an executionMapping.`);
    }
    if (entry.coverageClassification !== "FULL" && entry.executionMapping) {
      entryErrors.push(
        `${entry.zephyrKey} is ${entry.coverageClassification}; candidates cannot be execution mappings.`,
      );
    }

    if (entry.executionMapping) {
      try {
        validateExecutionTargets(entry.executionMapping, manifest.projectKey);
      } catch (error) {
        entryErrors.push(`${entry.zephyrKey}: ${error.message}`);
      }
      const { spec, testTitle } = entry.executionMapping;
      if (typeof spec !== "string" || !spec.trim()) {
        entryErrors.push(`FULL case ${entry.zephyrKey} requires a mapped spec path.`);
      } else {
        const absoluteSpec = path.resolve(REPO_ROOT, spec);
        if (!absoluteSpec.startsWith(`${REPO_ROOT}${path.sep}`)) {
          entryErrors.push(`Mapped spec path is outside the repository for ${entry.zephyrKey}.`);
        } else {
          let source;
          try {
            source = await readSpec(absoluteSpec);
          } catch {
            entryErrors.push(`Mapped spec is missing for ${entry.zephyrKey}: ${spec}.`);
          }
          if (source !== undefined &&
              (typeof testTitle !== "string" || !testTitle.trim() || !hasDeclaredTestTitle(source, testTitle))) {
            entryErrors.push(`Mapped test title was not found as a test declaration for ${entry.zephyrKey}: ${testTitle || "(blank)"}.`);
          }
        }
      }
      const fingerprint = mappingFingerprint(entry.executionMapping);
      const mappedEntries = executionMappings.get(fingerprint) ?? [];
      mappedEntries.push(entry);
      executionMappings.set(fingerprint, mappedEntries);
    }

    reportEntries.push({
      zephyrKey: entry.zephyrKey,
      internalScenarioId: entry.internalScenarioId,
      workbookScenario: entry.workbookScenario,
      playwrightSpecAndTestTitle: entry.executionMapping
        ? `${entry.executionMapping.spec} :: ${entry.executionMapping.testTitle}`
        : candidates.length
          ? candidates
            .map((candidate) => `CANDIDATE ONLY — ${candidate.spec} :: ${candidate.testTitle}`)
            .join("\n")
          : "—",
      coverageClassification: entry.coverageClassification,
      mappingValidationStatus: "VALID",
      missingCoverage: entry.missingCoverage,
      recommendation: entry.recommendation,
      executionMapping: entry.executionMapping ?? null,
    });

    if (entryErrors.length) {
      reportEntries.at(-1).mappingValidationStatus = "INVALID";
      reportEntries.at(-1).validationErrors = entryErrors;
      errors.push(...entryErrors);
    } else if (entry.coverageClassification === "PARTIAL") {
      reportEntries.at(-1).mappingValidationStatus = "VALID_CANDIDATE_ONLY";
    } else if (entry.coverageClassification === "NOT AUTOMATED") {
      reportEntries.at(-1).mappingValidationStatus = "VALID_NOT_AUTOMATED";
    } else {
      reportEntries.at(-1).mappingValidationStatus = "VALID_EXECUTION_MAPPING";
    }
  }

  for (const [fingerprint, mappedEntries] of executionMappings) {
    if (mappedEntries.length < 2) {
      continue;
    }
    const group = mappedEntries[0].executionMapping.multiCaseGroup;
    const rationale = mappedEntries[0].executionMapping.sharedCoverageRationale;
    const explicitlyJustified = group && rationale && mappedEntries.every((entry) =>
      entry.executionMapping.multiCaseGroup === group &&
      entry.executionMapping.sharedCoverageRationale === rationale,
    );
    if (!explicitlyJustified) {
      const message = `Playwright test is assigned to multiple Zephyr keys without a shared-coverage justification: ${fingerprint}.`;
      errors.push(message);
      for (const entry of mappedEntries) {
        const reportEntry = reportEntries.find((item) => item.zephyrKey === entry.zephyrKey);
        reportEntry.mappingValidationStatus = "INVALID";
        reportEntry.validationErrors = [...(reportEntry.validationErrors ?? []), message];
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    projectKey: manifest?.projectKey ?? null,
    mode: "offline-read-only",
    dryRun,
    valid: errors.length === 0,
    approvedZephyrKeyCount: approvedKeys.size,
    manifestEntryCount: entries.length,
    publishableExecutionMappingCount: reportEntries.filter(
      (entry) => entry.mappingValidationStatus === "VALID_EXECUTION_MAPPING",
    ).length,
    entries: reportEntries,
    errors,
  };
}

async function main() {
  const envText = await readFile(path.join(REPO_ROOT, ".env"), "utf8");
  const environment = dotenv.parse(envText);
  const dryRun = environment.ZEPHYR_DRY_RUN?.trim().toLowerCase() === "true";
  const [manifestText, workbookRecords] = await Promise.all([
    readFile(MANIFEST_PATH, "utf8"),
    readWorkbookRecords(),
  ]);
  const manifest = JSON.parse(manifestText);
  const report = await validateMappingManifest(manifest, {
    workbookRecords,
    dryRun,
    readSpec: (filePath) => readFile(filePath, "utf8"),
  });

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  process.stdout.write(
    `Zephyr mapping validation ${report.valid ? "passed" : "failed"}: ${report.entries.length} entries, ${report.publishableExecutionMappingCount} publishable execution mappings. Report: ${path.relative(REPO_ROOT, REPORT_PATH).replace(/\\/g, "/")}\n`,
  );
  if (!report.valid) {
    process.stderr.write(`${report.errors.join("\n")}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`Zephyr mapping validation failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
