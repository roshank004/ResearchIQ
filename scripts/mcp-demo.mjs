import "dotenv/config";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";

const env = { ...getDefaultEnvironment(), MCP_USER_ID: randomUUID() };
for (const key of ["MONGODB_URI", "MONGODB_DATABASE", "MONGODB_NAMESPACE", "OPENROUTER_API_KEY", "OPENROUTER_QUERY_MODEL", "OPENROUTER_RESPONSE_MODEL", "OPENROUTER_SITE_URL", "OPENROUTER_APP_NAME", "TAVILY_API_KEY", "EMBEDDING_MODEL", "EMBEDDING_DIMENSIONS", "OPENAI_API_KEY", "OPENAI_BASE_URL"]) if (process.env[key]) env[key] = process.env[key];
const transport = new StdioClientTransport({ command: process.execPath, args: [resolve("dist-backend/src/mcp/server.js")], env, stderr: "pipe" });
const client = new Client({ name: "researchiq-local-demo", version: "1.0.0" });
try {
  await client.connect(transport);
  const discovered = await client.listTools();
  const tool = discovered.tools.find((item) => item.name === "list_documents");
  if (!tool) throw new Error("list_documents tool was not discovered");
  const result = await client.callTool({ name: tool.name, arguments: { limit: 1 } });
  const firstText = result.content.find((item) => item.type === "text")?.text ?? "[]";
  const docs = JSON.parse(firstText);
  console.log(JSON.stringify({ connected: true, discoveredTools: discovered.tools.length, executedTool: tool.name, syntheticUserDocumentCount: Array.isArray(docs) ? docs.length : null, isError: result.isError ?? false }));
  if (result.isError) process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
  await transport.close().catch(() => {});
}
