import "dotenv/config";
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI must be set in .env");
const [databaseName, collectionName] = (process.env.MONGODB_NAMESPACE || "researchiq.documents").split(".");
if (!databaseName || !collectionName) throw new Error("MONGODB_NAMESPACE must be database.collection");
const dimensions = Number(process.env.EMBEDDING_DIMENSIONS || 1536);
if (!Number.isInteger(dimensions) || dimensions < 1) throw new Error("EMBEDDING_DIMENSIONS must be a positive integer");

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
try {
  await client.connect();
  const database = client.db(databaseName);
  const collectionExists = (await database.listCollections({ name: collectionName }, { nameOnly: true }).toArray()).length > 0;
  if (!collectionExists) {
    await database.createCollection(collectionName);
    console.log(`Created collection ${databaseName}.${collectionName}.`);
  }
  const collection = database.collection(collectionName);
  const indexes = await collection.listSearchIndexes().toArray();
  const existing = indexes.find((index) => index.name === "vector_index");
  if (!existing) {
    await collection.createSearchIndex({
      name: "vector_index",
      type: "vectorSearch",
      definition: {
        fields: [
          { type: "vector", path: "embedding", numDimensions: dimensions, similarity: "cosine" },
          { type: "filter", path: "user_id" },
          { type: "filter", path: "document_id" },
        ],
      },
    });
    console.log("Created Atlas vector index vector_index.");
  } else {
    const fields = existing.latestDefinition?.fields ?? existing.definition?.fields ?? [];
    const vectorField = fields.find((field) => field.path === "embedding" && field.type === "vector");
    if (vectorField && vectorField.numDimensions !== dimensions) {
      throw new Error(`vector_index dimensions are ${vectorField.numDimensions}; configured embedding dimensions are ${dimensions}. Update the index in Atlas after confirming the intended model.`);
    }
    if (vectorField && vectorField.similarity !== "cosine") {
      throw new Error("vector_index uses a non-cosine similarity metric; verify the intended embedding configuration in Atlas.");
    }
    console.log(`Found Atlas index vector_index (status: ${existing.status ?? "unknown"}).`);
  }

  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const index = (await collection.listSearchIndexes().toArray()).find((item) => item.name === "vector_index");
    if (index?.queryable) {
      console.log("Atlas vector index is queryable.");
      process.exitCode = 0;
      break;
    }
    if (index?.status === "FAILED") throw new Error("Atlas vector index build failed; inspect its status in Atlas.");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  if (process.exitCode !== 0) throw new Error("Timed out waiting for vector_index to become queryable.");
} finally {
  await client.close();
}
