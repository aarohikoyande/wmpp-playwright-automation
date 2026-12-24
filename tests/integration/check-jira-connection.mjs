import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import jiraClientModule from "../../src/integrations/jira/JiraCloudClient.js";

const { createJiraCloudClient, redactSecrets } = jiraClientModule;

export async function checkJiraConnection(
  environment = process.env,
  clientFactory = createJiraCloudClient,
) {
  try {
    const client = clientFactory(environment);
    return await client.checkProjectAccess();
  } catch {
    return {
      authenticated: false,
      projectAccessible: false,
      status: null,
      error: "Jira connection configuration is missing or invalid.",
    };
  }
}

export function formatConnectionResult(result, environment = process.env) {
  const projectKey = environment.JIRA_PROJECT_KEY?.trim() || "configured project";
  const lines = [
    `Authentication: ${result.authenticated ? "successful" : "failed"}`,
    `Project ${projectKey}: ${result.projectAccessible ? "accessible" : "inaccessible"}`,
    `HTTP status code: ${result.status ?? "unavailable"}`,
  ];
  if (!result.authenticated || !result.projectAccessible) {
    lines.push(
      `Error: ${redactSecrets(result.error || "Jira access could not be verified.", environment)}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const configuredEnvFile = process.env.DOTENV_CONFIG_PATH?.trim();
  const envFile = configuredEnvFile
    ? path.resolve(process.cwd(), configuredEnvFile)
    : path.resolve(process.cwd(), ".env");
  const dotenvResult = loadDotenv({ path: envFile });
  const jiraEnvironment = {
    ...process.env,
    ...(dotenvResult.parsed || {}),
  };

  const result = await checkJiraConnection(jiraEnvironment);
  process.stdout.write(formatConnectionResult(result, jiraEnvironment));
  if (!result.authenticated || !result.projectAccessible) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    const result = {
      authenticated: false,
      projectAccessible: false,
      status: null,
      error: "Jira connection check could not be completed.",
    };
    process.stdout.write(formatConnectionResult(result));
    process.exitCode = 1;
  });
}
