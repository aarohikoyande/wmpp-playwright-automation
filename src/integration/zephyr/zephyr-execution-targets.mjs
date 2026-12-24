export function validateExecutionTargets(mapping, projectKey) {
  const targets = mapping?.zephyrExecutions;
  if (targets === undefined) return [];
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new Error("zephyrExecutions must be a non-empty array when configured.");
  }

  const escapedProjectKey = projectKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const cyclePattern = new RegExp(`^${escapedProjectKey}-R\\d+$`);
  const executionPattern = new RegExp(`^${escapedProjectKey}-E\\d+$`);
  const cycles = new Set();
  const keys = new Set();
  const ids = new Set();

  for (const target of targets) {
    if (
      !target || typeof target !== "object" || Array.isArray(target) ||
      typeof target.cycleKey !== "string" || !cyclePattern.test(target.cycleKey) ||
      typeof target.executionKey !== "string" || !executionPattern.test(target.executionKey) ||
      !Number.isSafeInteger(target.executionId) || target.executionId <= 0
    ) {
      throw new Error("Each zephyrExecutions entry must have a valid project cycle key, execution key, and positive numeric execution ID.");
    }
    if (cycles.has(target.cycleKey) || keys.has(target.executionKey) || ids.has(target.executionId)) {
      throw new Error("zephyrExecutions entries must have unique cycle keys, execution keys, and execution IDs.");
    }
    cycles.add(target.cycleKey);
    keys.add(target.executionKey);
    ids.add(target.executionId);
  }
  return targets;
}
