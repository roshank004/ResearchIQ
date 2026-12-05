import { z } from "zod";
import { NextResponse } from "next/server";
import { isResponse, requireUser, assertSameOrigin, jsonError } from "../../../lib/http";
import { collection } from "../../../lib/db";

const schema = z.object({
  preferredModel: z.string().regex(/^openrouter\/[a-z0-9._/-]{3,120}$/i).optional(),
  defaultMode: z.enum(["quick", "deep", "document", "hybrid"]).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
});

export async function GET() {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const preferences = await (await collection("user_preferences")).findOne({ user_id: auth.id }, { projection: { _id: 0, user_id: 0 } });
  return NextResponse.json({ ok: true, preferences: preferences ?? { preferredModel: process.env.OPENROUTER_RESPONSE_MODEL || "openrouter/openai/gpt-4o-mini", defaultMode: "quick", theme: "system" } });
}

export async function PATCH(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  try {
    const update = schema.parse(await request.json());
    await (await collection("user_preferences")).updateOne({ user_id: auth.id }, { $set: { ...update, updated_at: new Date() }, $setOnInsert: { created_at: new Date() } }, { upsert: true });
    return NextResponse.json({ ok: true, preferences: update });
  } catch {
    return jsonError("Invalid settings", 400);
  }
}
