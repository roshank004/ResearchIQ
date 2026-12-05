import { MongoClient, type Collection, type Db, type Document } from "mongodb";

type MongoCache = { client?: MongoClient; db?: Db; connecting?: Promise<Db> };
const globalCache = globalThis as typeof globalThis & { researchIqMongo?: MongoCache };
const cache = globalCache.researchIqMongo ?? (globalCache.researchIqMongo = {});

export async function getDatabase(): Promise<Db> {
  if (cache.db) return cache.db;
  if (cache.connecting) return cache.connecting;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required for application persistence");
  const databaseName = process.env.MONGODB_DATABASE || process.env.MONGODB_NAMESPACE?.split(".")[0] || "researchiq";
  cache.client ??= new MongoClient(uri, { maxPoolSize: 20, serverSelectionTimeoutMS: 10_000 });
  cache.connecting = cache.client.connect().then(() => {
    cache.db = cache.client!.db(databaseName);
    return cache.db;
  }).finally(() => { cache.connecting = undefined; });
  return cache.connecting;
}

export async function collection<T extends Document = Document>(name: string): Promise<Collection<T>> {
  return (await getDatabase()).collection<T>(name);
}

export async function ensureDatabaseIndexes(): Promise<void> {
  const users = await collection("users");
  const sessions = await collection("sessions");
  const documents = await collection("document_records");
  const research = await collection("research_sessions");
  await Promise.all([
    users.createIndex({ email_normalized: 1 }, { unique: true }),
    sessions.createIndex({ token_hash: 1 }, { unique: true }),
    sessions.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
    documents.createIndex({ user_id: 1, checksum: 1 }, { unique: true }),
    documents.createIndex({ user_id: 1, created_at: -1 }),
    research.createIndex({ user_id: 1, updated_at: -1 }),
  ]);
}
