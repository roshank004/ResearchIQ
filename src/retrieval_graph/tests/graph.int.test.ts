import { describe, expect, it } from "@jest/globals";
import { Document } from "@langchain/core/documents";
import { retrieveDocuments } from "../researcher_graph/graph.js";

describe("research provider boundary (mocked)", () => {
  it("retrieves web documents without opening MongoDB when explicitly disabled", async () => {
    const search = async (query: string) => [new Document({
      pageContent: `Result for ${query}`,
      metadata: { source: "https://example.test/research" },
    })];
    const result = await retrieveDocuments(
      { query: "climate adaptation" } as never,
      { configurable: { useVectorStore: false } } as never,
      search,
    );
    const documents = result.documents as Document[] | undefined;
    expect(documents).toHaveLength(1);
    expect(documents?.[0]?.metadata.source).toBe("https://example.test/research");
  });

  it("falls back to retrieved web sources if Atlas embedding/retrieval fails", async () => {
    const search = async () => [new Document({ pageContent: "web evidence", metadata: { source: "https://web.test" } })];
    const vectorSearch = async () => { throw new Error("mocked embedding quota error"); };
    const previous = process.env.RESEARCH_SEARCH_RETRIES;
    process.env.RESEARCH_SEARCH_RETRIES = "0";
    try {
      const result = await retrieveDocuments(
        { query: "question" } as never,
        { configurable: { useVectorStore: true } } as never,
        search,
        vectorSearch,
      );
      expect(result.documents).toHaveLength(1);
      expect((result.documents as Document[])[0]?.metadata.source).toBe("https://web.test");
    } finally {
      if (previous === undefined) delete process.env.RESEARCH_SEARCH_RETRIES;
      else process.env.RESEARCH_SEARCH_RETRIES = previous;
    }
  });

});
