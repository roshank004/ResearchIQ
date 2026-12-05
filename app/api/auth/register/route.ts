import { z } from "zod";
import { NextResponse } from "next/server";
import { createSession, registerUser } from "../../../../lib/auth";
import { allowRateLimit, assertSameOrigin, jsonError } from "../../../../lib/http";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
});

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowRateLimit(`register:${ip}`, 5, 15 * 60_000)) return jsonError("Too many registration attempts", 429);
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  try {
    const input = schema.parse(await request.json());
    const user = await registerUser(input.email, input.name, input.password);
    await createSession(user);
    return NextResponse.json({ ok: true, user }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return jsonError("Check your name, email, and password (at least 12 characters)", 400);
    if (error instanceof Error && error.message.includes("already exists")) return jsonError(error.message, 409);
    return jsonError("Unable to create the account right now", 503);
  }
}
