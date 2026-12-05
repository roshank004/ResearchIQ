# Architecture and verification

## Application

- `app/` contains the Next.js App Router pages and Node runtime API routes.
- `components/` contains the responsive workspace, sidebar/history, upload/search, MCP console, auth, theme, and settings UI.
- `lib/auth.ts` stores salted bcrypt hashes and SHA-256 hashes of opaque session tokens in MongoDB. The session cookie is HTTP-only, SameSite=Lax, scoped to `/`, and Secure in production.
- `lib/research.ts` persists user-owned research sessions, turns, plans, and citations; it streams graph progress and response chunks through SSE.
- `lib/documents.ts` validates supported file formats, extracts PDF/DOCX/text content, chunks it, writes embeddings and ownership metadata to Atlas, filters every retrieval by `user_id`, and removes partial records on ingestion failure.
- `src/retrieval_graph/` implements LangGraph analysis/planning/search/evaluation/report generation. Tavily requests and retries are bounded. The final response receives retrieved evidence and citation references.
- `src/mcp/server.ts` registers read-only user-scoped tools with the official MCP TypeScript SDK. `lib/mcp-client.ts` starts the compiled server with an explicit environment allowlist and enforces a tool allowlist/timeout.
- `app/api/research/[id]/pdf` generates a real PDF report with references. API request/response shapes are documented in [API.md](./API.md).

## TypeScript and builds

`tsconfig.backend.json` emits backend/MCP files into `dist-backend` using Node ESM `.js` specifiers. Root `tsconfig.json` uses Next's bundler resolution and generated route types. Next's Webpack extension alias resolves backend `.js` source specifiers to TypeScript while the backend output remains valid Node ESM. The PDF route and parsers run in the Node runtime and are externalized from Next's server bundle.

## User isolation and security

Every private page checks the session on the server. Research, messages, sources, preferences, uploaded file records, chunks, vector filters, and MCP operations include the authenticated user ID. Uploads are limited to 10 MB and PDF/DOCX/text/Markdown. Research and upload APIs validate inputs and apply per-process rate limits. Request mutations validate same-origin headers. Tavily results are treated as untrusted text; the client renders report text as React elements rather than injecting HTML. Browser links are opened with `rel=noreferrer`.

MCP tools are read-only and an allowlist is applied before discovery and execution. No destructive or external-write tool is registered. If such tools are added, they need explicit approval tied to the user, action, and arguments; the current simple `APPROVE` token check must not be treated as production authorization.

Rate limits are in-process and reset when the service restarts. A multi-instance production deployment should move limits and job state to shared infrastructure. Research streams are long-lived; deploy on a persistent Node service rather than a short-timeout serverless function. Atlas remains the durable store; no Docker service is required for local development.

## Verification status

The production build and route validation passed in the approved Windows process environment. The Jest suites cover local and mocked behavior. The OpenRouter, Tavily, and Atlas checks ran against live services, including a synthetic Atlas vector round trip. Edge exercised signup, the dashboard research form, all four research modes, TXT and PDF upload, a PDF page citation, follow-up, history reads, and PDF download. The browser harness and commands are documented in [README-RESEARCHIQ.md](./README-RESEARCHIQ.md).

Development and production use separate Next output directories. The MCP stdio transport also requires permission to create a child process. DOCX and Markdown parsing, cancellation at the provider boundary, and full report Markdown formatting need further verification or implementation. The graph currently supports an MCP tool that invokes research. The graph itself does not dispatch tools through MCP. Sensitive actions remain unavailable.

For commands and provider setup, see [README-RESEARCHIQ.md](./README-RESEARCHIQ.md). The Atlas Vector Search index definition is also listed there.
