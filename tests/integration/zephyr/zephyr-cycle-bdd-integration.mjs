import { main } from "../../src/integration/zephyr/zephyr-cycle-bdd-integration.mjs";

main().catch((error) => {
  process.stderr.write(`Zephyr-to-Playwright integration failed: ${error.message}\n`);
  process.exitCode = 1;
});
