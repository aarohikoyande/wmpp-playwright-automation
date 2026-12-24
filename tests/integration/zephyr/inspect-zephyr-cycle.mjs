import { main } from "../../src/integration/zephyr/inspect-zephyr-cycle.mjs";

main().catch((error) => {
  process.stderr.write(
    `Zephyr cycle inspection failed: ${error instanceof Error ? error.message : "Unexpected error."}\n`,
  );
  process.exitCode = 1;
});
