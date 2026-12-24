import { main } from "../../src/integration/zephyr/publish-zephyr-results.mjs";

main().catch((error) => {
  process.stderr.write(`Zephyr Scale publishing failed: ${error.message}\n`);
  process.exitCode = 1;
});
