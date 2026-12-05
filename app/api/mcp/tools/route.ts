import { z } from "zod";
import { NextResponse } from "next/server";
import { requireUser, isResponse, assertSameOrigin, allowRateLimit, jsonError } from "../../../../lib/http";
import { collection } from "../../../../lib/db";
import { discoverMcpTools, invokeMcpTool } from "../../../../lib/mcp-client";

export const runtime = "nodejs";
export async function GET() {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  try {
    const tools = await discoverMcpTools(auth.id);
    return NextResponse.json({ ok: true, tools });
  } catch {
    return jsonError("MCP server is unavailable; run the backend build and check server configuration", 503);
  }
}

const inputSchema = z.object({ name: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/), arguments: z.record(z.string(), z.unknown()), approvalToken: z.string().optional() });
const sensitiveTools = new Set(["delete_document", "send_external_message", "write_external_data"]);
export async function POST(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  if (!allowRateLimit(`mcp:${auth.id}`, 20, 60_000)) return jsonError("Tool rate limit reached", 429);
  try {
    const input = inputSchema.parse(await request.json());
    if (sensitiveTools.has(input.name) && input.approvalToken !== "APPROVE") return jsonError("This action requires explicit approval", 403);
    const logs = await collection<{ _id: string; user_id: string; tool: string; status: string; created_at: Date; completed_at?: Date } & import("mongodb").Document>("mcp_execution_logs");
    const logId = crypto.randomUUID();
    await logs.insertOne({ _id: logId, user_id: auth.id, tool: input.name, status: "running", created_at: new Date() });
    try {
      const result = await invokeMcpTool(auth.id, input.name, input.arguments);
      await logs.updateOne({ _id: logId, user_id: auth.id }, { $set: { status: "completed", completed_at: new Date() } });
      return NextResponse.json({ ok: true, result, executionId: logId });
    } catch {
      await logs.updateOne({ _id: logId, user_id: auth.id }, { $set: { status: "failed", completed_at: new Date() } });
      return jsonError("MCP tool execution failed or was not allowed", 502);
    }
  } catch (error) {
    return error instanceof z.ZodError ? jsonError("Invalid MCP tool request", 400) : jsonError("MCP tool service is unavailable", 503);
  }
}
