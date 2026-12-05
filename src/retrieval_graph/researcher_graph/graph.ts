/**
 * Researcher graph used in the conversational retrieval system as a subgraph.
 * This module defines the core structure and functionality of the researcher graph,
 * which is responsible for generating search queries and retrieving relevant documents.
 */

import { StateGraph, END, START, Send } from "@langchain/langgraph";
import { z } from "zod";

import { RunnableConfig } from "@langchain/core/runnables";
import { ensureAgentConfiguration } from "../configuration.js";
import { QueryStateAnnotation, ResearcherStateAnnotation } from "./state.js";
import { loadChatModel } from "../../shared/utils.js";
import { createTavilySearch, getSearchRetryCount, withRetries, type WebSearch } from "./search.js";

async function generateQueries(
  state: typeof ResearcherStateAnnotation.State,
  config: RunnableConfig,
): Promise<typeof ResearcherStateAnnotation.Update> {
  if (process.env.RESEARCH_USE_LLM_QUERIES === "true" && !process.env.OPENROUTER_API_KEY) {
    throw new Error("RESEARCH_USE_LLM_QUERIES=true requires OPENROUTER_API_KEY");
  }
  if (!process.env.OPENROUTER_API_KEY) {
    return { queries: [state.question].slice(0, 4) };
  }
  const Response = z.object({
    queries: z.array(z.string()),
  });

  const configuration = ensureAgentConfiguration(config);
  const model = (await loadChatModel(configuration.queryModel)) as unknown as { withStructuredOutput: (schema: typeof Response) => { invoke: (input: unknown) => Promise<{ queries: string[] }> } };
  const messages: { role: string; content: string }[] = [
    { role: "system", content: configuration.generateQueriesSystemPrompt },
    { role: "human", content: state.question },
  ];
  const response = await model.withStructuredOutput(Response).invoke(messages);
  return { queries: response.queries.map((query) => query.trim()).filter(Boolean).slice(0, 4) };
}

export async function retrieveDocuments(
  state: typeof QueryStateAnnotation.State,
  config: RunnableConfig,
  search: WebSearch = createTavilySearch(),
  vectorSearch: (query: string, config: RunnableConfig) => Promise<import("@langchain/core/documents").Document[]> = async (query, vectorConfig) => {
    const { makeRetriever } = await import("../../shared/retrieval.js");
    const retriever = await makeRetriever(vectorConfig);
    return retriever.invoke(query, vectorConfig);
  },
): Promise<typeof ResearcherStateAnnotation.Update> {
  const configurable = config.configurable as Record<string, unknown> | undefined;
  const mode = configurable?.researchMode ?? "quick";
  const useWeb = mode !== "document";
  const useVectorStore = configurable?.useVectorStore !== false;
  const webDocs = useWeb
    ? await withRetries(() => search(state.query), getSearchRetryCount())
    : [];
  if (!useVectorStore) {
    if (mode === "document") throw new Error("Document research requires Atlas vector retrieval to be enabled.");
    return { documents: webDocs };
  }
  try {
    const vectorDocs = await withRetries(() => vectorSearch(state.query, config), getSearchRetryCount());
    return { documents: [...webDocs, ...vectorDocs] };
  } catch (error) {
    // Atlas can be unavailable during web-only research; document-only mode must fail clearly.
    if (mode !== "document" && process.env.RESEARCH_REQUIRE_VECTOR_STORE !== "true") return { documents: webDocs };
    throw error;
  }
}

function retrieveInParallel(
  state: typeof ResearcherStateAnnotation.State,
): Send[] {
  return state.queries.map(
    (query: string) => new Send("retrieveDocuments", { query }),
  );
}

// Define the graph
const builder = new StateGraph({
  stateSchema: ResearcherStateAnnotation,
})
  .addNode("generateQueries", generateQueries)
  .addNode("retrieveDocuments", retrieveDocuments)
  .addEdge(START, "generateQueries")
  .addConditionalEdges("generateQueries", retrieveInParallel, [
    "retrieveDocuments",
  ])
  .addEdge("retrieveDocuments", END);

// Compile into a graph object that you can invoke and deploy.
export const graph = builder
  .compile()
  .withConfig({ runName: "ResearcherGraph" });
