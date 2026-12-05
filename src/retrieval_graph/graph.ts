import {
  StateGraph,
  END,
  START,
  LangGraphRunnableConfig,
} from "@langchain/langgraph";
import { z } from "zod";
import { RunnableConfig } from "@langchain/core/runnables";

import {
  AgentConfigurationAnnotation,
  ensureAgentConfiguration,
} from "./configuration.js";
import { graph as researcherGraph } from "./researcher_graph/graph.js";
import { AgentStateAnnotation, InputStateAnnotation } from "./state.js";
import { formatDocs, loadChatModel } from "../shared/utils.js";
import { evaluateResearchSources, routeResearchQuery } from "./workflow.js";
import { AIMessage } from "@langchain/core/messages";

async function analyzeAndRouteQuery(
  state: typeof AgentStateAnnotation.State,
  config: RunnableConfig,
): Promise<typeof AgentStateAnnotation.Update> {
  const userMessage = [...state.messages].reverse().find((message) => message._getType() === "human");
  if (userMessage && typeof userMessage.content === "string") {
    const deterministicRoute = routeResearchQuery(userMessage.content);
    if (deterministicRoute !== "research") {
      const response = new AIMessage(
        deterministicRoute === "general"
          ? "Hello! What topic or information are you interested in discussing or researching?"
          : "What specific information or assistance do you need help with?",
      );
      return {
        router: {
          type: deterministicRoute,
          logic: deterministicRoute === "more-info" ? "Please clarify the request." : "This is a simple conversational exchange.",
        },
        messages: [response],
      };
    }
    if (state.mode === "document" || state.mode === "hybrid") {
      return {
        router: {
          type: "research",
          logic: "The selected research mode requires retrieval-grounded evidence.",
        },
      };
    }
    if (!process.env.OPENROUTER_API_KEY) {
      return {
        router: {
          type: "research",
          logic: "Specific factual question selected for general research.",
        },
      };
    }
  }
  const configuration = ensureAgentConfiguration(config);
  const model = await loadChatModel(configuration.queryModel);
  const messages = [
    { role: "system", content: configuration.routerSystemPrompt },
    ...state.messages,
  ];
  const Router = z
    .object({
      logic: z.string(),
      type: z.enum(["more-info", "research", "general"]),
    })
    .describe("Classify user query.");
  const response = await (model as unknown as { withStructuredOutput: (schema: typeof Router) => { invoke: (input: unknown) => Promise<{ logic: string; type: "more-info" | "research" | "general" }> } }).withStructuredOutput(Router).invoke(messages);
  return { router: { logic: response.logic, type: response.type } };
}

function routeQuery(
  state: typeof AgentStateAnnotation.State,
): "createResearchPlan" | "askForMoreInfo" | "respondToGeneralQuery" {
  const type = state.router.type;
  if (type === "research") {
    return "createResearchPlan";
  } else if (type === "more-info") {
    return "askForMoreInfo";
  } else if (type === "general") {
    return "respondToGeneralQuery";
  } else {
    throw new Error(`Unknown router type ${type}`);
  }
}

async function askForMoreInfo(
  state: typeof AgentStateAnnotation.State,
  config: RunnableConfig,
): Promise<typeof AgentStateAnnotation.Update> {
  const configuration = ensureAgentConfiguration(config);
  const model = await loadChatModel(configuration.queryModel);
  const systemPrompt = configuration.moreInfoSystemPrompt.replace(
    "{logic}",
    state.router.logic,
  );
  const messages = [
    { role: "system", content: systemPrompt },
    ...state.messages,
  ];
  const response = await model.invoke(messages);
  return { messages: [response] };
}

async function respondToGeneralQuery(
  state: typeof AgentStateAnnotation.State,
  config: RunnableConfig,
): Promise<typeof AgentStateAnnotation.Update> {
  const configuration = ensureAgentConfiguration(config);
  const model = await loadChatModel(configuration.queryModel);
  const systemPrompt = configuration.generalSystemPrompt.replace(
    "{logic}",
    state.router.logic,
  );
  const messages = [
    { role: "system", content: systemPrompt },
    ...state.messages,
  ];
  const response = await model.invoke(messages);
  return { messages: [response] };
}

async function createResearchPlan(
  state: typeof AgentStateAnnotation.State,
  config: RunnableConfig,
): Promise<typeof AgentStateAnnotation.Update> {
  const Plan = z
    .object({
      steps: z.array(z.string()),
    })
    .describe("Generate research plan.");

  const configuration = ensureAgentConfiguration(config);
  const model = (await loadChatModel(configuration.queryModel)) as unknown as { withStructuredOutput: (schema: typeof Plan) => { invoke: (input: unknown) => Promise<{ steps: string[] }> } };
  const messages = [
    { role: "system", content: configuration.researchPlanSystemPrompt },
    ...state.messages,
  ];
  const response = await model.withStructuredOutput(Plan).invoke(messages);
  const maxSteps = state.mode === "deep" || state.mode === "hybrid" ? 4 : 1;
  const steps = response.steps.filter((step) => step.trim()).slice(0, maxSteps);
  return { steps, researchPlan: steps, documents: "delete", sources: [] };
}

async function conductResearch(
  state: typeof AgentStateAnnotation.State,
  config: LangGraphRunnableConfig,
): Promise<typeof AgentStateAnnotation.Update> {
  const parentConfig = config as RunnableConfig;
  const result = await researcherGraph.invoke(
    { question: state.steps[0] },
    { ...config, configurable: { ...parentConfig.configurable, researchMode: state.mode } } as never,
  );
  return {
    documents: result.documents,
    sources: result.documents,
    researchPlan: state.researchPlan.length ? state.researchPlan : state.steps,
    steps: state.steps.slice(1),
  };
}

function evaluateRelevance(
  state: typeof AgentStateAnnotation.State,
): typeof AgentStateAnnotation.Update {
  const documents = evaluateResearchSources(state.sources, Number(process.env.RESEARCH_MIN_SOURCE_SCORE ?? 0.15));
  return { documents, sources: documents };
}

function checkFinished(
  state: typeof AgentStateAnnotation.State,
): "conductResearch" | "evaluateRelevance" {
  return state.steps && state.steps.length > 0 ? "conductResearch" : "evaluateRelevance";
}

async function respond(
  state: typeof AgentStateAnnotation.State,
  config: RunnableConfig,
): Promise<typeof AgentStateAnnotation.Update> {
  const configuration = ensureAgentConfiguration(config);
  const model = await loadChatModel(configuration.responseModel);
  const context = formatDocs(state.documents);
  const prompt = configuration.responseSystemPrompt.replace(
    "{context}",
    context,
  );
  const reportFormat = state.mode === "deep" || state.mode === "hybrid"
    ? "Return a structured report with a title, executive summary, key findings, detailed analysis, conclusion, and references. Cite every factual finding."
    : "Return a concise answer with only the necessary explanation and source citations.";
  const reportContext = `${prompt}\n\nReport format: ${reportFormat}\nResearch plan:\n${state.researchPlan.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n\nSources:\n${state.documents.map((doc, index) => `[${index + 1}] ${String(doc.metadata?.title ?? "Source")} — ${String(doc.metadata?.source ?? "URL unavailable")}`).join("\n")}`;
  const messages = [{ role: "system", content: reportContext }, ...state.messages];
  const response = await model.invoke(messages);
  return { messages: [response] };
}

// Define the graph
const builder = new StateGraph(
  {
    stateSchema: AgentStateAnnotation,
    input: InputStateAnnotation,
  },
  AgentConfigurationAnnotation,
)
  .addNode("analyzeAndRouteQuery", analyzeAndRouteQuery)
  .addNode("askForMoreInfo", askForMoreInfo)
  .addNode("respondToGeneralQuery", respondToGeneralQuery)
  .addNode("createResearchPlan", createResearchPlan)
  .addNode("conductResearch", conductResearch, { subgraphs: [researcherGraph] })
  .addNode("evaluateRelevance", evaluateRelevance)
  .addNode("respond", respond)
  .addEdge(START, "analyzeAndRouteQuery")
  .addConditionalEdges("analyzeAndRouteQuery", routeQuery, [
    "askForMoreInfo",
    "respondToGeneralQuery",
    "createResearchPlan",
  ])
  .addEdge("createResearchPlan", "conductResearch")
  .addConditionalEdges("conductResearch", checkFinished, [
    "conductResearch",
    "evaluateRelevance",
  ])
  .addEdge("evaluateRelevance", "respond")
  .addEdge("askForMoreInfo", END)
  .addEdge("respondToGeneralQuery", END)
  .addEdge("respond", END);

// Compile into a graph object that you can invoke and deploy.
export const graph = builder
  .compile()
  .withConfig({ runName: "RetrievalGraph" });
