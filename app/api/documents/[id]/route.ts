import { NextResponse } from "next/server";
import { requireUser, isResponse, assertSameOrigin, jsonError } from "../../../../lib/http";
import { collection } from "../../../../lib/db";
import { deleteUserDocument, type UserDocument } from "../../../../lib/documents";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await context.params;
  const document = await (await collection<UserDocument>("document_records")).findOne({ _id: id, user_id: auth.id }, { projection: { checksum: 0, error_code: 0 } });
  return document ? NextResponse.json({ ok: true, document }) : jsonError("Document not found", 404);
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  const { id } = await context.params;
  const confirmation = new URL(request.url).searchParams.get("confirm");
  if (confirmation !== "DELETE") return jsonError("Explicit delete confirmation is required", 400);
  const removed = await deleteUserDocument(auth.id, id);
  return removed ? NextResponse.json({ ok: true }) : jsonError("Document not found", 404);
}
