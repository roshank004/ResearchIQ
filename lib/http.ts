import { NextResponse } from "next/server";
import { getCurrentUser, type SafeUser } from "./auth.js";

export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function requireUser(): Promise<SafeUser | NextResponse> {
  try {
    const user = await getCurrentUser();
    return user ?? jsonError("Authentication required", 401);
  } catch {
    return jsonError("Authentication service is unavailable", 503);
  }
}

export function isResponse(value: SafeUser | NextResponse): value is NextResponse {
  return value instanceof NextResponse;
}

export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const originUrl = new URL(origin);
    const forwardedHost = request.headers.get("x-forwarded-host");
    const host = forwardedHost || request.headers.get("host");
    const forwardedProtocol = request.headers.get("x-forwarded-proto");
    const protocol = forwardedProtocol || new URL(request.url).protocol.slice(0, -1);
    return originUrl.host === host && originUrl.protocol.slice(0, -1) === protocol;
  } catch {
    return false;
  }
}

const buckets = new Map<string, { count: number; resetAt: number }>();
export function allowRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [bucketKey, value] of buckets) if (value.resetAt <= now) buckets.delete(bucketKey);
    }
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}
