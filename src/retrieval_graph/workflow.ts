import { Document } from "@langchain/core/documents";

export type QueryRoute = "research" | "general" | "more-info";

/** Deterministic, conservative guardrail used before the model router. */
export function routeResearchQuery(query: string): QueryRoute {
  const normalized = query.trim();
  if (normalized.length < 3) return "more-info";
  if (/^(hi|hello|hey|thanks|thank you|good morning|good evening)(?:\s+there)?[!. ]*$/i.test(normalized)) {
    return "general";
  }
  if (/\b(it|this|that) (doesn't|does not|isn't|is not) work\b/i.test(normalized) && normalized.split(/\s+/).length < 8) {
    return "more-info";
  }
  return "research";
}

export function evaluateResearchSources(documents: Document[], minScore = 0.15): Document[] {
  const seen = new Set<string>();
  return documents
    .filter((document) => {
      const url = String(document.metadata?.source ?? document.metadata?.url ?? "");
      const key = url || document.pageContent.slice(0, 160);
      if (!document.pageContent.trim() || (document.metadata?.score !== undefined && Number(document.metadata.score) < minScore) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((document, index) => new Document({
      pageContent: document.pageContent,
      metadata: { ...document.metadata, citationNumber: index + 1 },
    }));
}
