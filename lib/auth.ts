import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { collection, ensureDatabaseIndexes } from "./db.js";

const COOKIE_NAME = "researchiq_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;
type UserRecord = { _id: string; email: string; email_normalized: string; name: string; password_hash: string; created_at: Date };
export type SafeUser = { id: string; email: string; name: string };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function registerUser(email: string, name: string, password: string): Promise<SafeUser> {
  await ensureDatabaseIndexes();
  const normalized = email.trim().toLowerCase();
  const users = await collection<UserRecord>("users");
  const existing = await users.findOne({ email_normalized: normalized });
  if (existing) throw new Error("An account with that email already exists");
  const { hash } = await import("bcryptjs");
  const user: UserRecord = {
    _id: randomBytes(16).toString("hex"),
    email: normalized,
    email_normalized: normalized,
    name: name.trim().slice(0, 80),
    password_hash: await hash(password, 12),
    created_at: new Date(),
  };
  await users.insertOne(user);
  return { id: user._id, email: user.email, name: user.name };
}

export async function authenticateUser(email: string, password: string): Promise<SafeUser | null> {
  const users = await collection<UserRecord>("users");
  const user = await users.findOne({ email_normalized: email.trim().toLowerCase() });
  if (!user) return null;
  const { compare } = await import("bcryptjs");
  if (!await compare(password, user.password_hash)) return null;
  return { id: user._id, email: user.email, name: user.name };
}

export async function createSession(user: SafeUser): Promise<void> {
  await ensureDatabaseIndexes();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await (await collection("sessions")).insertOne({ token_hash: hashToken(token), user_id: user.id, created_at: new Date(), expires_at: expiresAt });
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await (await collection("sessions")).findOne({ token_hash: hashToken(token), expires_at: { $gt: new Date() } });
  if (!session) return null;
  const user = await (await collection<UserRecord>("users")).findOne({ _id: session.user_id });
  return user ? { id: user._id, email: user.email, name: user.name } : null;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (token) await (await collection("sessions")).deleteOne({ token_hash: hashToken(token) });
  jar.set(COOKIE_NAME, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}
