import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { randomUUID } from "node:crypto";
import { graph } from "../src/retrieval_graph/graph.js";
import { collection } from "./db.js";

export type ResearchMode = "quick" | "deep" | "document" | "hybrid";
type ResearchSession = { _id: string; user_id: string; title: string; mode: ResearchMode; status: string; created_at: Date; updated_at: Date; answer?: string };
type SavedMessage = { _id: string; user_id: string; session_id: string; role: "user" | "assistant"; content: string; created_at: Date };
type Source = { _id: string; user_id: string; session_id: string; citation: number; title: string; url: string; kind: string; document_id?: string; page_number?: number };

function event(type: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function createResearchStream(options: {
  userId: string;
  query: string;
  mode: ResearchMode;
  model?: string;
  documentIds?: string[];
  sessionId?: string;
  signal?: AbortSignal;
}): Promise<Response> {
  const id = options.sessionId || randomUUID();
  const now = new Date();
  const sessions = await collection<ResearchSession>("research_sessions");
  let session: ResearchSession;
  if (options.sessionId) {
    const existing = await sessions.findOne({ _id: id, user_id: options.userId });
    if (!existing) return Response.json({ ok: false, error: "Research not found" }, { status: 404 });
    session = existing;
    await sessions.updateOne({ _id: id, user_id: options.userId }, { $set: { status: "running", updated_at: now } });
    const history = await (await collection<SavedMessage>("messages")).find({ session_id: id, user_id: options.userId }).sort({ created_at: 1 }).toArray();
    const previousMessages = history.map((message) => message.role === "user" ? new HumanMessage(message.content) : new AIMessage(message.content));
    previousMessages.push(new HumanMessage(options.query));
    await (await collection<SavedMessage>("messages")).insertOne({ _id: randomUUID(), user_id: options.userId, session_id: id, role: "user", content: options.query, created_at: now });
    return buildStream(id, session.title, options, previousMessages, session.mode);
  }

  session = { _id: id, user_id: options.userId, title: options.query.slice(0, 100), mode: options.mode, status: "running", created_at: now, updated_at: now };
  await sessions.insertOne(session);
  await (await collection<SavedMessage>("messages")).insertOne({ _id: randomUUID(), user_id: options.userId, session_id: id, role: "user", content: options.query, created_at: now });
  return buildStream(id, session.title, options, [new HumanMessage(options.query)], options.mode);
}

function buildStream(id: string, title: string, options: { userId: string; query: string; mode: ResearchMode; model?: string; documentIds?: string[]; signal?: AbortSignal }, messages: (HumanMessage | AIMessage)[], mode: ResearchMode): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let isClosed = false;
      const send = (type: string, payload: unknown) => {
        if (isClosed || options.signal?.aborted) return;
        try { controller.enqueue(event(type, payload)); } catch { isClosed = true; }
      };
      const run = async () => {
        let answer = "";
        let streamedAnswer = "";
        let latestSources: Array<Record<string, unknown>> = [];
        let latestPlan: string[] = [];
        try {
          const preferences = await (await collection("user_preferences")).findOne({ user_id: options.userId });
          const preferredModel = options.model ?? (typeof preferences?.preferredModel === "string"
            ? preferences.preferredModel
            : process.env.OPENROUTER_RESPONSE_MODEL || "openrouter/openai/gpt-4o-mini");
          send("session", { id });
          const updates = await graph.stream(
            { messages, mode },
            {
              configurable: {
                retrieverProvider: "mongodb",
                embeddingModel: process.env.EMBEDDING_MODEL || "openrouter/openai/text-embedding-3-small",
                queryModel: preferredModel,
                responseModel: preferredModel,
                useVectorStore: mode === "document" || process.env.RESEARCH_USE_VECTOR_STORE !== "false",
                searchKwargs: { preFilter: { user_id: options.userId, ...(options.documentIds?.length ? { document_id: { $in: options.documentIds } } : {}) } },
              },
              recursionLimit: 30,
              streamMode: ["updates", "messages", "debug"],
            } as never,
          );
          for await (const raw of updates as AsyncIterable<unknown>) {
            if (options.signal?.aborted) break;
            let modeName = "updates";
            let payload: unknown = raw;
            if (Array.isArray(raw) && typeof raw[0] === "string") [modeName, payload] = raw;
            if (modeName === "debug") {
              const debug = payload as { type?: string; payload?: { name?: string } };
              if (debug.type === "task") send("progress", { node: debug.payload?.name ?? "research", status: "running" });
              continue;
            }
            if (modeName === "messages") {
              if (Array.isArray(payload)) {
                const chunk = payload[0] as { content?: unknown } | undefined;
                const metadata = payload[1] as Record<string, unknown> | undefined;
                const node = metadata?.langgraph_node ?? metadata?.node;
                if (node === "respond" && typeof chunk?.content === "string") {
                  streamedAnswer += chunk.content;
                  send("token", { text: chunk.content });
                }
              }
              continue;
            }
            const update = payload as Record<string, Record<string, unknown>>;
            for (const [node, output] of Object.entries(update)) {
              send("progress", { node, status: "completed" });
              if (node === "createResearchPlan" && Array.isArray(output.steps)) latestPlan = output.steps as string[];
              if (latestPlan.length && node === "createResearchPlan") send("plan", { steps: latestPlan });
              if (Array.isArray(output.documents)) latestSources = output.documents as Array<Record<string, unknown>>;
              if (Array.isArray(output.sources)) latestSources = output.sources as Array<Record<string, unknown>>;
              if (latestSources.length && node === "evaluateRelevance") send("sources", { count: latestSources.length });
              if (["respond", "respondToGeneralQuery", "askForMoreInfo"].includes(node) && Array.isArray(output.messages)) {
                const message = output.messages.at(-1) as { content?: unknown } | undefined;
                answer = typeof message?.content === "string" ? message.content : "";
                if (!streamedAnswer) send("token", { text: answer });
              }
            }
          }
          if (options.signal?.aborted) {
            await (await collection<ResearchSession>("research_sessions")).updateOne({ _id: id, user_id: options.userId }, { $set: { status: "cancelled", updated_at: new Date() } });
            send("cancelled", { id });
            return;
          }
          if (!answer) throw new Error("report_generation_failed");
          const sourceRecords: Source[] = latestSources.map((document, index) => {
            const metadata = document.metadata as Record<string, unknown> | undefined;
            const url = String(metadata?.source ?? metadata?.url ?? "");
            return {
              _id: randomUUID(), user_id: options.userId, session_id: id,
              citation: Number(metadata?.citationNumber ?? index + 1),
              title: String(metadata?.title ?? "Source"), url,
              kind: url.startsWith("document:") ? "document" : "web",
              ...(metadata?.document_id ? { document_id: String(metadata.document_id) } : {}),
              ...(metadata?.page_number ? { page_number: Number(metadata.page_number) } : {}),
            };
          }).filter((source) => source.url.length > 0);
          const db = await import("./db.js");
          await Promise.all([
            db.collection<SavedMessage>("messages").then((messagesCollection) => messagesCollection.insertOne({ _id: randomUUID(), user_id: options.userId, session_id: id, role: "assistant", content: answer, created_at: new Date() })),
            db.collection<ResearchSession>("research_sessions").then((sessionsCollection) => sessionsCollection.updateOne({ _id: id, user_id: options.userId }, { $set: { status: "completed", answer, plan: latestPlan, updated_at: new Date() } })),
            ...(sourceRecords.length ? [db.collection<Source>("sources").then((sourcesCollection) => sourcesCollection.insertMany(sourceRecords))] : []),
          ]);
          send("complete", { id, title, answer, plan: latestPlan, sources: sourceRecords });
        } catch (error) {
          const message = error instanceof Error ? error.message.replace(/(?:sk|or)-[A-Za-z0-9_-]{8,}/gi, "[redacted]").slice(0, 240) : "unknown error";
          console.error("Research workflow failed", { name: error instanceof Error ? error.name : typeof error, message });
          await (await collection<ResearchSession>("research_sessions")).updateOne({ _id: id, user_id: options.userId }, { $set: { status: "failed", updated_at: new Date() } }).catch(() => {});
          send("error", { message: "Research could not be completed. Check provider configuration and try again." });
        } finally {
          if (!isClosed) {
            isClosed = true;
            try { controller.close(); } catch { /* stream already cancelled by the client */ }
          }
        }
      };
      void run();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
