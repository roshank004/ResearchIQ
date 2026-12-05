import { NextResponse } from "next/server";
import { destroySession } from "../../../../lib/auth";
import { assertSameOrigin, jsonError } from "../../../../lib/http";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  try {
    await destroySession();
    return NextResponse.json({ ok: true });
  } catch {
    return jsonError("Unable to log out right now", 503);
  }
}
