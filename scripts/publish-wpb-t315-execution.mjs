import { config as loadDotenv } from "dotenv";
import { publishExistingZephyrExecution } from "./zephyr-existing-execution-publisher.mjs";
import { pathToFileURL } from "node:url";

const COMPATIBILITY_TARGET = Object.freeze({
  projectKey: "WPB",
  cycleKey: "WPB-R61",
  testCaseKey: "WPB-T315",
});

export async function publishWpbT315Execution(options = {}) {
  const environment = options.environment ?? process.env;
  for (const [name, expected] of [
    ["ZEPHYR_PROJECT_KEY", COMPATIBILITY_TARGET.projectKey],
    ["ZEPHYR_TEST_CYCLE_KEY", COMPATIBILITY_TARGET.cycleKey],
    ["ZEPHYR_TEST_CASE_KEY", COMPATIBILITY_TARGET.testCaseKey],
  ]) {
    const configured = environment[name]?.trim();
    if (configured && configured !== expected) {
      throw new Error(`${name} must be ${expected} for the compatibility command.`);
    }
  }

  return publishExistingZephyrExecution({
    ...options,
    target: COMPATIBILITY_TARGET,
    environment: {
      ...environment,
      ZEPHYR_PROJECT_KEY: COMPATIBILITY_TARGET.projectKey,
      ZEPHYR_TEST_CYCLE_KEY: COMPATIBILITY_TARGET.cycleKey,
      ZEPHYR_TEST_CASE_KEY: COMPATIBILITY_TARGET.testCaseKey,
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadDotenv();
  try {
    await publishWpbT315Execution();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
