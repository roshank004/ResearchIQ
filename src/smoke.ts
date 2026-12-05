// dotenv is a dev dependency used by this local-only CLI entry point.
// eslint-disable-next-line import/no-extraneous-dependencies
import { config as loadEnvironment } from "dotenv";
loadEnvironment();
import { HumanMessage } from "@langchain/core/messages";
import { graph } from "./retrieval_graph/graph.js";
import { closeAtlasClient } from "./shared/retrieval.js";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run smoke -- "your research question"');
  process.exitCode = 2;
} else {
  try {
    const result = await graph.invoke(
      { messages: [new HumanMessage(question)] },
      { configurable: {
        useVectorStore: process.env.RESEARCH_USE_VECTOR_STORE !== "false" && Boolean(process.env.MONGODB_URI),
        embeddingModel: process.env.EMBEDDING_MODEL || "openrouter/openai/text-embedding-3-small",
      }, recursionLimit: 30 } as never,
    );
    const answer = result.messages.at(-1);
    console.log(typeof answer?.content === "string" ? answer.content : JSON.stringify(answer?.content, null, 2));
  } finally {
    await closeAtlasClient();
  }
}
