import { readdir, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const requestedSuite = process.argv[2] ?? "all";
const validSuites = new Set([
  "all",
  "accessibility",
  "browser",
  "chromium",
  "firefox",
  "functional",
  "webkit",
]);

if (!validSuites.has(requestedSuite)) {
  throw new Error(
    `Unknown report suite "${requestedSuite}". Choose: ${[...validSuites].join(", ")}.`,
  );
}

const reportRoot = fileURLToPath(new URL("../playwright-report/", import.meta.url));
const suiteFolder = join(reportRoot, requestedSuite);
let entries;

try {
  entries = await readdir(suiteFolder, { withFileTypes: true });
} catch (error) {
  if (error instanceof Error && "code" in error && error.code === "ENOENT") {
    throw new Error(
      `No ${requestedSuite} HTML report exists yet. Run the corresponding Playwright tests first.`,
    );
  }
  throw error;
}

const reports = await Promise.all(
  entries
    .filter((entry) => entry.isDirectory())
    .map(async (entry) => {
      const reportFolder = join(suiteFolder, entry.name);
      try {
        const index = await stat(join(reportFolder, "index.html"));
        return { reportFolder, modifiedAt: index.mtimeMs };
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
          return undefined;
        }
        throw error;
      }
    }),
);
const latestReport = reports
  .filter((report) => report !== undefined)
  .sort((left, right) => right.modifiedAt - left.modifiedAt)[0];

if (!latestReport) {
  throw new Error(
    `No completed ${requestedSuite} HTML report was found in ${resolve(suiteFolder)}.`,
  );
}

const playwrightCli = fileURLToPath(
  new URL("../node_modules/playwright/cli.js", import.meta.url),
);
const result = spawnSync(
  process.execPath,
  [playwrightCli, "show-report", latestReport.reportFolder],
  { stdio: "inherit" },
);

if (result.error) {
  throw result.error;
}
process.exitCode = result.status ?? 1;
