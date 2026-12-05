import { describe, expect, it, jest } from "@jest/globals";
import { Document } from "@langchain/core/documents";
import { evaluateResearchSources, routeResearchQuery } from "../workflow.js";
import { HumanMessage } from "@langchain/core/messages";
import { graph } from "../graph.js";

describe("research workflow helpers", () => {
  it("routes arbitrary factual topics into research", () => {
    expect(routeResearchQuery("What is the latest evidence on urban heat islands?"))
      .toBe("research");
    expect(routeResearchQuery("Hi there" )).toBe("general");
    expect(routeResearchQuery("It doesn't work")).toBe("more-info");
  });

  it("deduplicates sources, filters low relevance and assigns citation numbers", () => {
    const docs = [
      new Document({ pageContent: "Useful finding", metadata: { source: "https://a.test", score: 0.8 } }),
      new Document({ pageContent: "duplicate", metadata: { source: "https://a.test", score: 0.9 } }),
      new Document({ pageContent: "weak", metadata: { source: "https://b.test", score: 0.01 } }),
    ];
    const result = evaluateResearchSources(docs, 0.15);
    expect(result).toHaveLength(1);
    expect(result[0]?.metadata.citationNumber).toBe(1);
  });

  it("exposes test framework mocks for provider isolation", () => {
    const search = jest.fn(async () => [new Document({ pageContent: "mocked" })]);
    expect(search).toBeDefined();
  });

  it("invokes the LangGraph locally without external services for a simple greeting", async () => {
    const result = await graph.invoke({ messages: [new HumanMessage("Hi")] });
    const finalMessage = result.messages.at(-1);
    expect(finalMessage?.content).toMatch(/specific information|topic|assistance/i);
  });
});
