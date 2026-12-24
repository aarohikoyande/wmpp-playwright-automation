import { main } from "../../src/integration/zephyr/validate-zephyr-mapping.mjs";

main().catch((error) => {
  process.stderr.write(`Zephyr mapping validation failed: ${error.message}\n`);
  process.exitCode = 1;
});
