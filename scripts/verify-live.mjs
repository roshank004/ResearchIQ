import "dotenv/config";
import { OpenAIEmbeddings } from "@langchain/openai";
import { MongoClient } from "mongodb";

const checks = {};
const model = (process.env.OPENROUTER_QUERY_MODEL || "openrouter/openai/gpt-4o-mini").replace(/^openrouter\//, "");
try {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply exactly: ResearchIQ live check" }], max_tokens: 12 }),
  });
  checks.openrouter = { ok: response.ok, status: response.status, model: response.ok ? (await response.json()).model : undefined };
} catch (error) {
  checks.openrouter = { ok: false, error: error?.status ? `HTTP ${error.status}` : error?.code || error?.name || "request failed" };
}

try {
  const embeddingSpec = process.env.EMBEDDING_MODEL || "openrouter/openai/text-embedding-3-small";
  const slash = embeddingSpec.indexOf("/");
  const embeddingProvider = slash >= 0 ? embeddingSpec.slice(0, slash) : "openai";
  const embeddingName = slash >= 0 ? embeddingSpec.slice(slash + 1) : embeddingSpec;
  const isOpenRouter = embeddingProvider === "openrouter";
  const embeddings = new OpenAIEmbeddings({
    model: embeddingName,
    apiKey: isOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY,
    dimensions: Number(process.env.EMBEDDING_DIMENSIONS || 1536),
    timeout: 12000,
    maxRetries: 0,
    configuration: isOpenRouter
      ? { baseURL: "https://openrouter.ai/api/v1" }
      : process.env.OPENAI_BASE_URL ? { baseURL: process.env.OPENAI_BASE_URL } : undefined,
  });
  const vector = await embeddings.embedQuery("ResearchIQ embedding verification");
  checks.embeddings = { ok: true, dimensions: vector.length };
} catch (error) {
  checks.embeddings = { ok: false, error: error?.status ? `HTTP ${error.status}` : error?.code || error?.name || "request failed" };
}

try {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: "Atlas Vector Search vector index fields", max_results: 1 }),
  });
  const data = await response.json();
  checks.tavily = { ok: response.ok && Array.isArray(data.results), status: response.status, resultCount: data.results?.length ?? 0 };
} catch (error) {
  checks.tavily = { ok: false, error: error?.name || "request failed" };
}

let mongo;
try {
  mongo = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });
  await mongo.connect();
  const [databaseName = "researchiq", collectionName = "documents"] = (process.env.MONGODB_NAMESPACE || "researchiq.documents").split(".");
  const collection = mongo.db(databaseName).collection(collectionName);
  const indexes = await collection.listSearchIndexes().toArray();
  const vectorIndex = indexes.find((index) => index.name === "vector_index");
  checks.mongodb = {
    ok: true,
    namespaceExists: (await mongo.db(databaseName).listCollections({ name: collectionName }, { nameOnly: true }).toArray()).length > 0,
    vectorIndex: vectorIndex ? { status: vectorIndex.status, queryable: vectorIndex.queryable } : "missing",
  };
} catch (error) {
  checks.mongodb = { ok: false, error: error?.code || error?.name || "connection failed" };
} finally {
  await mongo?.close().catch(() => {});
}

console.log(JSON.stringify(checks, null, 2));
if (Object.values(checks).some((check) => check.ok !== true || check.vectorIndex === "missing" || check.vectorIndex?.queryable === false)) process.exitCode = 1;
