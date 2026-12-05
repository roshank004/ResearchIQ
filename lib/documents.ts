import { createHash, randomUUID } from "node:crypto";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { Document } from "@langchain/core/documents";
import { collection, ensureDatabaseIndexes } from "./db.js";
import { makeAtlasVectorStore } from "../src/shared/retrieval.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set([".pdf", ".docx", ".txt", ".md", ".markdown"]);

export type UserDocument = {
  _id: string;
  user_id: string;
  file_name: string;
  file_type: string;
  size_bytes: number;
  checksum: string;
  status: "processing" | "ready" | "failed";
  chunk_count: number;
  created_at: Date;
  error_code?: string;
};

export function splitIntoChunks(text: string, chunkSize = 1200, overlap = 160): string[] {
  const maxSize = Math.min(Math.max(chunkSize, 200), 5000);
  const chunkOverlap = Math.min(Math.max(overlap, 0), Math.floor(maxSize / 3));
  const normalized = text.replace(/\r\n/g, "\n").replace(/[\t\u00a0]+/g, " ").trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + maxSize, normalized.length);
    if (end < normalized.length) {
      const boundary = Math.max(normalized.lastIndexOf("\n\n", end), normalized.lastIndexOf(". ", end), normalized.lastIndexOf(" ", end));
      if (boundary > start + Math.floor(maxSize * 0.55)) end = boundary + 1;
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - chunkOverlap);
  }
  return chunks;
}

async function extractPages(fileName: string, bytes: Buffer): Promise<Array<{ pageNumber?: number; text: string }>> {
  const ext = fileName.toLowerCase().slice(fileName.lastIndexOf("."));
  if (!ALLOWED.has(ext)) throw new Error("unsupported_file_type");
  if (ext === ".pdf") {
    if (bytes.length < 5 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("invalid_pdf");
    const parser = new PDFParse({ data: bytes });
    try {
      const result = await parser.getText();
      return result.pages.map((page) => ({ pageNumber: page.num, text: page.text }));
    } finally {
      await parser.destroy();
    }
  }
  if (ext === ".docx") {
    if (bytes.length < 4 || bytes.subarray(0, 2).toString("hex") !== "504b") throw new Error("invalid_docx");
    const result = await mammoth.extractRawText({ buffer: bytes });
    return [{ text: result.value }];
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text.includes("\0")) throw new Error("invalid_text_file");
  return [{ text }];
}

export async function ingestDocument(userId: string, fileName: string, bytes: Buffer, mimeType: string): Promise<UserDocument> {
  if (!bytes.length || bytes.length > MAX_FILE_BYTES) throw new Error("file_size_limit");
  const checksum = createHash("sha256").update(bytes).digest("hex");
  await ensureDatabaseIndexes();
  const records = await collection<UserDocument>("document_records");
  const duplicate = await records.findOne({ user_id: userId, checksum });
  if (duplicate) throw new Error("duplicate_document");
  const id = randomUUID();
  const now = new Date();
  const record: UserDocument = {
    _id: id,
    user_id: userId,
    file_name: fileName.slice(0, 180),
    file_type: mimeType,
    size_bytes: bytes.length,
    checksum,
    status: "processing",
    chunk_count: 0,
    created_at: now,
  };
  await records.insertOne(record);
  try {
    const pages = await extractPages(fileName, bytes);
    const recordsForIndex = pages.flatMap(({ pageNumber, text }) => splitIntoChunks(text).map((pageContent, index) => ({
      pageContent,
      metadata: {
        user_id: userId,
        document_id: id,
        file_name: record.file_name,
        file_type: mimeType,
        ...(pageNumber ? { page_number: pageNumber } : {}),
        chunk_id: `${id}:${pageNumber ?? 0}:${index}`,
        created_at: now,
        source: `document:${id}`,
        title: record.file_name,
      },
    })));
    if (!recordsForIndex.length) throw new Error("document_contains_no_text");
    const store = await makeAtlasVectorStore();
    for (let offset = 0; offset < recordsForIndex.length; offset += 32) {
      const batch = recordsForIndex.slice(offset, offset + 32);
      await store.addDocuments(batch.map((item) => new Document(item)), { ids: batch.map((item) => item.metadata.chunk_id) });
    }
    await records.updateOne({ _id: id, user_id: userId }, { $set: { status: "ready", chunk_count: recordsForIndex.length } });
    return { ...record, status: "ready", chunk_count: recordsForIndex.length };
  } catch (error) {
    await (await collection("documents")).deleteMany({ user_id: userId, document_id: id }).catch(() => {});
    const errorCode = error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : "document_processing_failed";
    await records.updateOne({ _id: id, user_id: userId }, { $set: { status: "failed", error_code: errorCode } });
    throw error;
  }
}

export async function searchUserDocuments(userId: string, query: string, documentIds?: string[], limit = 8) {
  const store = await makeAtlasVectorStore();
  const preFilter: Record<string, unknown> = { user_id: userId };
  if (documentIds?.length) preFilter.document_id = { $in: documentIds };
  return store.similaritySearch(query, Math.min(Math.max(limit, 1), 20), { preFilter });
}

export async function deleteUserDocument(userId: string, documentId: string): Promise<boolean> {
  const records = await collection<UserDocument>("document_records");
  const record = await records.findOne({ _id: documentId, user_id: userId });
  if (!record) return false;
  await (await collection("documents")).deleteMany({ user_id: userId, document_id: documentId });
  await records.deleteOne({ _id: documentId, user_id: userId });
  return true;
}
