import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [suite = "all", ...testArguments] = process.argv.slice(2);
const validSuites = new Set(["all", "accessibility", "browser", "functional"]);
const browserProjects = new Set(["chromium", "firefox", "webkit"]);

if (!validSuites.has(suite)) {
  throw new Error(
    `Unknown test suite "${suite}". Choose: ${[...validSuites].join(", ")}.`,
  );
}

function selectedBrowserProject(args) {
  const projectArgument = args.find((argument) =>
    argument.startsWith("--project="),
  );
  const projectIndex = args.indexOf("--project");
  const value = projectArgument?.slice("--project=".length) ??
    (projectIndex >= 0 ? args[projectIndex + 1] : undefined);
  if (!value || value.includes(",")) {
    return undefined;
  }
  return browserProjects.has(value) ? value : undefined;
}

const playwrightCli = fileURLToPath(
  new URL("../node_modules/playwright/cli.js", import.meta.url),
);
const runId = process.env.ZEPHYR_CYCLE_RUN_ID ??
  `${new Date().toISOString().replace(/[:.]/g, "-")}-${process.pid}-${randomUUID().slice(0, 8)}`;
if (!/^[A-Za-z0-9_-]+$/.test(runId)) {
  throw new Error("ZEPHYR_CYCLE_RUN_ID contains unsupported characters.");
}
const selectedProject = selectedBrowserProject(testArguments);
const reportSuite = suite === "all" ? selectedProject ?? suite : suite;
const result = spawnSync(
  process.execPath,
  [playwrightCli, "test", ...testArguments],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PLAYWRIGHT_REPORT_SUITE: reportSuite,
      PLAYWRIGHT_REPORT_RUN_ID: runId,
    },
  },
);

if (result.error) {
  throw result.error;
}
process.exitCode = result.status ?? 1;
