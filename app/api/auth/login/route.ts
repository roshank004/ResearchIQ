import { z } from "zod";
import { NextResponse } from "next/server";
import { authenticateUser, createSession } from "../../../../lib/auth";
import { allowRateLimit, assertSameOrigin, jsonError } from "../../../../lib/http";

const schema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) });
export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowRateLimit(`login:${ip}`, 10, 15 * 60_000)) return jsonError("Too many login attempts", 429);
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  try {
    const input = schema.parse(await request.json());
    const user = await authenticateUser(input.email, input.password);
    if (!user) return jsonError("Invalid email or password", 401);
    await createSession(user);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    if (error instanceof z.ZodError) return jsonError("Enter a valid email and password", 400);
    return jsonError("Unable to log in right now", 503);
  }
}
