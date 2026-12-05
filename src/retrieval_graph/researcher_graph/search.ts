import { Document } from "@langchain/core/documents";

export type WebSearch = (query: string) => Promise<Document[]>;

/** Build a Tavily adapter lazily so importing the graph does not require API keys. */
export function createTavilySearch(maxResults = 5): WebSearch {
  return async (query) => {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) throw new Error("TAVILY_API_KEY environment variable is not defined");
    const timeoutMs = Math.min(Math.max(Number(process.env.RESEARCH_PROVIDER_TIMEOUT_MS ?? 15000), 1000), 60000);
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ api_key: apiKey, query, max_results: maxResults }),
    });
    if (!response.ok) throw new Error(`Tavily search failed with HTTP ${response.status}`);
    const data = await response.json() as { results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      score?: number;
    }> };
    return (data.results ?? [])
      .filter((item) => item.url && item.content)
      .map((item) => new Document({
        pageContent: item.content!,
        metadata: {
          source: item.url,
          title: item.title ?? item.url,
          ...(typeof item.score === "number" ? { score: item.score } : {}),
          searchQuery: query,
        },
      }));
  };
}

export function getSearchRetryCount(): number {
  const parsed = Number(process.env.RESEARCH_SEARCH_RETRIES ?? 2);
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 0), 5) : 2;
}

export async function withRetries<T>(operation: () => Promise<T>, retries: number): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        const delay = Math.min(250 * 2 ** attempt, 2000);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  if (lastError && typeof lastError === "object" && "message" in lastError) {
    throw lastError;
  }
  throw new Error("Research operation failed");
}
