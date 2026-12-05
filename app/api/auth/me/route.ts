import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { jsonError } from "../../../../lib/http";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ ok: true, user });
  } catch {
    return jsonError("Authentication service is unavailable", 503);
  }
}
