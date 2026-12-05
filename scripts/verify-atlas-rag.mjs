import "dotenv/config";
import { Document } from "@langchain/core/documents";
import { OpenAIEmbeddings } from "@langchain/openai";
import { MongoDBAtlasVectorSearch } from "@langchain/mongodb";
import { MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI must be configured");
const [databaseName = "researchiq", collectionName = "documents"] = (process.env.MONGODB_NAMESPACE || "researchiq.documents").split(".");
const modelSpec = process.env.EMBEDDING_MODEL || "openrouter/openai/text-embedding-3-small";
const slash = modelSpec.indexOf("/");
const provider = slash < 0 ? "openai" : modelSpec.slice(0, slash);
const model = slash < 0 ? modelSpec : modelSpec.slice(slash + 1);
const isOpenRouter = provider === "openrouter";
const embeddings = new OpenAIEmbeddings({
  model,
  dimensions: Number(process.env.EMBEDDING_DIMENSIONS || 1536),
  apiKey: isOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY,
  timeout: 12000,
  maxRetries: 0,
  configuration: isOpenRouter
    ? { baseURL: "https://openrouter.ai/api/v1" }
    : process.env.OPENAI_BASE_URL ? { baseURL: process.env.OPENAI_BASE_URL } : undefined,
});
const marker = `researchiq-verification-${randomUUID()}`;
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });
let inserted = false;
try {
  await client.connect();
  const collection = client.db(databaseName).collection(collectionName);
  const store = new MongoDBAtlasVectorSearch(embeddings, { collection, textKey: "text", embeddingKey: "embedding", indexName: "vector_index" });
  const content = `ResearchIQ Atlas vector round-trip marker ${marker}. Search phrase: ${marker}.`;
  await store.addDocuments([new Document({ pageContent: content, metadata: { source: marker, title: "Temporary ResearchIQ verification", user_id: marker, document_id: marker } })]);
  inserted = true;
  const stored = await collection.findOne({ source: marker, user_id: marker, document_id: marker });
  if (!stored) throw new Error("Synthetic Atlas document was not persisted");
  let results = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    results = await store.similaritySearch(marker, 3, { preFilter: { user_id: marker } });
    if (results.length) break;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  const found = results.some((document) => document.metadata.source === marker && document.pageContent === content);
  console.log(JSON.stringify({ ok: found, namespace: `${databaseName}.${collectionName}`, vectorIndex: "vector_index", dimensions: Number(process.env.EMBEDDING_DIMENSIONS || 1536), ownerFilterApplied: true, resultCount: results.length, testDocumentReturned: results.some((document) => document.metadata.source === marker) }));
  if (!found) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error?.status ? `HTTP ${error.status}` : error?.code || error?.name || "verification failed" }));
  process.exitCode = 1;
} finally {
  if (inserted) await client.db(databaseName).collection(collectionName).deleteMany({ source: marker, user_id: marker, document_id: marker });
  await client.close();
}
