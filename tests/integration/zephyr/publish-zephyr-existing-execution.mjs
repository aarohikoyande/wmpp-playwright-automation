import { config as loadDotenv } from "dotenv";
import { publishExistingZephyrExecution } from "../../src/integration/zephyr/zephyr-existing-execution-publisher.mjs";

loadDotenv();

const target = {
  projectKey: process.env.ZEPHYR_PROJECT_KEY,
  cycleKey: process.env.ZEPHYR_TEST_CYCLE_KEY,
  testCaseKey: process.env.ZEPHYR_TEST_CASE_KEY,
};

try {
  await publishExistingZephyrExecution({ target });
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
