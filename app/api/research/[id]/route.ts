import { z } from "zod";
import { NextResponse } from "next/server";
import { requireUser, isResponse, assertSameOrigin, allowRateLimit, jsonError } from "../../../../lib/http";
import { collection } from "../../../../lib/db";
import { createResearchStream } from "../../../../lib/research";

type Session = { _id: string; user_id: string; title: string; mode: "quick" | "deep" | "document" | "hybrid"; status: string; created_at: Date; updated_at: Date; answer?: string; plan?: string[] };
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await context.params;
  const session = await (await collection<Session>("research_sessions")).findOne({ _id: id, user_id: auth.id });
  if (!session) return jsonError("Research not found", 404);
  const [messages, sources] = await Promise.all([
    (await collection("messages")).find({ session_id: id, user_id: auth.id }, { projection: { content: 1, role: 1, created_at: 1 } }).sort({ created_at: 1 }).toArray(),
    (await collection("sources")).find({ session_id: id, user_id: auth.id }, { projection: { citation: 1, title: 1, url: 1, kind: 1, document_id: 1, page_number: 1 } }).sort({ citation: 1 }).toArray(),
  ]);
  return NextResponse.json({ ok: true, research: { id, title: session.title, mode: session.mode, status: session.status, plan: session.plan ?? [], messages, sources, createdAt: session.created_at, updatedAt: session.updated_at } });
}

const renameSchema = z.object({ title: z.string().trim().min(1).max(100) });
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  const { id } = await context.params;
  try {
    const { title } = renameSchema.parse(await request.json());
    const result = await (await collection<Session>("research_sessions")).updateOne({ _id: id, user_id: auth.id }, { $set: { title, updated_at: new Date() } });
    return result.matchedCount ? NextResponse.json({ ok: true }) : jsonError("Research not found", 404);
  } catch (error) {
    return error instanceof z.ZodError ? jsonError("Invalid title", 400) : jsonError("Could not rename research", 503);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  if (new URL(request.url).searchParams.get("confirm") !== "DELETE") return jsonError("Explicit delete confirmation is required", 400);
  const { id } = await context.params;
  const selector = { session_id: id, user_id: auth.id };
  const removed = await (await collection<Session>("research_sessions")).deleteOne({ _id: id, user_id: auth.id });
  if (!removed.deletedCount) return jsonError("Research not found", 404);
  await Promise.all([collection("messages").then((c) => c.deleteMany(selector)), collection("sources").then((c) => c.deleteMany(selector))]);
  return NextResponse.json({ ok: true });
}

const followUpSchema = z.object({ query: z.string().trim().min(2).max(4000) });
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  if (!allowRateLimit(`research:${auth.id}`, 10, 60_000)) return jsonError("Research rate limit reached", 429);
  const { id } = await context.params;
  try {
    const { query } = followUpSchema.parse(await request.json());
    const session = await (await collection<Session>("research_sessions")).findOne({ _id: id, user_id: auth.id });
    if (!session) return jsonError("Research not found", 404);
    return await createResearchStream({ userId: auth.id, query, mode: session.mode, sessionId: id, signal: request.signal });
  } catch (error) {
    return error instanceof z.ZodError ? jsonError("Enter a follow-up question", 400) : jsonError("Unable to continue research", 503);
  }
}
