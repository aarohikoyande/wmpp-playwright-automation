import { config as loadDotenv } from "dotenv";
import { publishWpbT315Execution } from "../../src/integration/zephyr/publish-wpb-t315-execution.mjs";

loadDotenv();
try {
  await publishWpbT315Execution();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
