import { z } from "zod";
import { requireUser, isResponse, assertSameOrigin, allowRateLimit, jsonError } from "../../../lib/http";
import { createResearchStream } from "../../../lib/research";
import { collection } from "../../../lib/db";

export const runtime = "nodejs";
export const maxDuration = 180;
const inputSchema = z.object({ query: z.string().trim().min(5).max(4000), mode: z.enum(["quick", "deep", "document", "hybrid"]).default("quick"), model: z.string().regex(/^openrouter\/[a-z0-9._/-]{3,120}$/i).optional(), documentIds: z.array(z.string().uuid()).max(30).optional() });

export async function GET(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const params = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(params.get("limit") || 20), 1), 100);
  const before = params.get("before");
  const query: Record<string, unknown> = { user_id: auth.id };
  if (before && !Number.isNaN(Date.parse(before))) query.updated_at = { $lt: new Date(before) };
  const sessions = await (await collection("research_sessions")).find(query).sort({ updated_at: -1 }).limit(limit).toArray();
  return Response.json({ ok: true, research: sessions.map(({ _id, title, mode, status, created_at, updated_at }) => ({ id: _id, title, mode, status, createdAt: created_at, updatedAt: updated_at })) });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  if (!allowRateLimit(`research:${auth.id}`, 10, 60_000)) return jsonError("Research rate limit reached", 429);
  try {
    const input = inputSchema.parse(await request.json());
    if (input.mode === "document" && process.env.RESEARCH_USE_VECTOR_STORE === "false") return jsonError("Document mode requires vector retrieval", 503);
    return await createResearchStream({ userId: auth.id, query: input.query, mode: input.mode, model: input.model, documentIds: input.documentIds, signal: request.signal });
  } catch (error) {
    if (error instanceof z.ZodError) return jsonError("Enter a research question (5 to 4000 characters)", 400);
    return jsonError("Unable to start research", 503);
  }
}
