import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";

const DEFAULT_TOOLS = ["search_web", "search_documents", "list_documents", "retrieve_document_chunks", "summarize_document", "generate_research_report"];
const PASSTHROUGH_ENV = ["MONGODB_URI", "MONGODB_DATABASE", "MONGODB_NAMESPACE", "OPENROUTER_API_KEY", "OPENROUTER_QUERY_MODEL", "OPENROUTER_RESPONSE_MODEL", "OPENROUTER_SITE_URL", "OPENROUTER_APP_NAME", "TAVILY_API_KEY", "EMBEDDING_MODEL", "EMBEDDING_DIMENSIONS", "OPENAI_API_KEY", "OPENAI_BASE_URL", "RESEARCH_PROVIDER_TIMEOUT_MS"];

function toolAllowlist(): Set<string> {
  const configured = process.env.MCP_TOOL_ALLOWLIST?.split(",").map((value) => value.trim()).filter(Boolean);
  return new Set(configured?.length ? configured : DEFAULT_TOOLS);
}

async function withMcpClient<T>(userId: string, operation: (client: Client) => Promise<T>): Promise<T> {
  const serverPath = resolve(process.cwd(), "dist-backend", "src", "mcp", "server.js");
  const inheritedEnv = ["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "NODE_ENV"];
  const env = Object.fromEntries(inheritedEnv.filter((name) => process.env[name]).map((name) => [name, process.env[name]!])) as Record<string, string>;
  env.MCP_USER_ID = userId;
  for (const name of PASSTHROUGH_ENV) if (process.env[name]) env[name] = process.env[name]!;
  const transport = new StdioClientTransport({ command: process.execPath, args: [serverPath], env, stderr: "pipe" });
  const client = new Client({ name: "researchiq-web", version: "1.0.0" });
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timeoutId = setTimeout(() => reject(new Error("MCP request timed out")), 20_000); });
  try {
    await Promise.race([client.connect(transport), timeout]);
    return await Promise.race([operation(client), timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    await client.close().catch(() => {});
    await transport.close().catch(() => {});
  }
}

export async function discoverMcpTools(userId: string) {
  const allowlist = toolAllowlist();
  return withMcpClient(userId, async (client) => {
    const result = await client.listTools();
    return result.tools.filter((tool) => allowlist.has(tool.name)).map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }));
  });
}

export async function invokeMcpTool(userId: string, name: string, args: Record<string, unknown>) {
  if (!toolAllowlist().has(name)) throw new Error("tool_not_allowed");
  return withMcpClient(userId, async (client) => {
    const tools = await client.listTools();
    if (!tools.tools.some((tool) => tool.name === name)) throw new Error("tool_not_found");
    return client.callTool({ name, arguments: args });
  });
}
