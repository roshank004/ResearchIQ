import { z } from "zod";
import { NextResponse } from "next/server";
import { requireUser, isResponse, assertSameOrigin, allowRateLimit, jsonError } from "../../../lib/http";
import { collection } from "../../../lib/db";
import { ingestDocument, type UserDocument } from "../../../lib/documents";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const params = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(params.get("limit") || 25), 1), 100);
  const before = params.get("before");
  const query: Record<string, unknown> = { user_id: auth.id };
  if (before && !Number.isNaN(Date.parse(before))) query.created_at = { $lt: new Date(before) };
  const records = await collection<UserDocument>("document_records");
  const items = await records.find(query, { projection: { checksum: 0, error_code: 0 } }).sort({ created_at: -1 }).limit(limit).toArray();
  return NextResponse.json({ ok: true, documents: items, nextBefore: items.length === limit ? items.at(-1)?.created_at : null });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  if (!allowRateLimit(`upload:${auth.id}`, 10, 60 * 60_000)) return jsonError("Upload limit reached", 429);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 11 * 1024 * 1024) return jsonError("Maximum upload request size is 11 MB", 413);
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Choose a file to upload", 400);
    if (file.size > 10 * 1024 * 1024) return jsonError("Maximum file size is 10 MB", 413);
    const accepted = new Set([".pdf", ".docx", ".txt", ".md", ".markdown"]);
    const extension = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (!accepted.has(extension)) return jsonError("Supported formats: PDF, DOCX, TXT, and Markdown", 415);
    const result = await ingestDocument(auth.id, file.name, Buffer.from(await file.arrayBuffer()), file.type);
    return NextResponse.json({ ok: true, document: { id: result._id, name: result.file_name, status: result.status, chunkCount: result.chunk_count } }, { status: 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "duplicate_document") return jsonError("You have already uploaded this file", 409);
    if (["file_size_limit", "invalid_pdf", "invalid_docx", "invalid_text_file", "unsupported_file_type", "document_contains_no_text"].includes(code)) return jsonError("The file is invalid or contains no extractable text", 400);
    return jsonError("Document processing failed; check embedding and Atlas service availability", 503);
  }
}

const searchSchema = z.object({ query: z.string().trim().min(2).max(1000), documentIds: z.array(z.string().uuid()).max(50).optional() });
export async function PUT(request: Request) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  if (!assertSameOrigin(request)) return jsonError("Invalid request origin", 403);
  if (!allowRateLimit(`document-search:${auth.id}`, 30, 60_000)) return jsonError("Document search limit reached", 429);
  try {
    const input = searchSchema.parse(await request.json());
    const { searchUserDocuments } = await import("../../../lib/documents");
    const documents = await searchUserDocuments(auth.id, input.query, input.documentIds, 8);
    return NextResponse.json({ ok: true, documents: documents.map((doc) => ({ text: doc.pageContent, source: doc.metadata.source, title: doc.metadata.title, page: doc.metadata.page_number, documentId: doc.metadata.document_id, score: doc.metadata.score })) });
  } catch (error) {
    if (error instanceof z.ZodError) return jsonError("Invalid document search query", 400);
    return jsonError("Document search is unavailable", 503);
  }
}
