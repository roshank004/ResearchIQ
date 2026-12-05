# ResearchIQ local setup and services

## Windows requirements

- Node.js 20 or newer and Yarn 1.22.22.
- MongoDB Atlas database and network access enabled for your development IP.
- OpenRouter API key for chat and the default `openai/text-embedding-3-small` embedding route.
- Tavily API key for web research.

Copy `.env.example` to `.env` and fill values locally. The application reads secrets from process environment; do not paste credentials into source or logs. Docker is not used.

## Atlas Vector Search index

The adapter targets `MONGODB_NAMESPACE=researchiq.documents`, text field `text`, vector field `embedding`, and index `vector_index`. Create an Atlas Vector Search index with this definition:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 1536, "similarity": "cosine" },
    { "type": "filter", "path": "user_id" },
    { "type": "filter", "path": "document_id" }
  ]
}
```

The dimensions must match `EMBEDDING_DIMENSIONS`. `yarn atlas:index` creates the collection/index if missing and waits for query readiness. It never drops existing data or replaces an existing index definition.

## Install and run

```powershell
yarn install --frozen-lockfile
yarn atlas:index
yarn typecheck:frontend
yarn typecheck:backend
yarn dev
```

For production verification:

```powershell
yarn test
yarn test:int
yarn lint
yarn verify:live
yarn verify:atlas-rag
yarn smoke -- "What are the main benefits of urban trees for reducing heat exposure?"
yarn build
yarn start
```

In Windows PowerShell, `yarn dev` starts the Next.js app at `http://localhost:3000`. The graph CLI is optional and not needed to run the web app. Production deployment should use a persistent Node.js service/container platform that supports long-lived Node routes and SSE; avoid serverless runtimes with short request limits for research streams. Docker is not required locally.

## Verification boundaries

`yarn test` and `yarn test:int` are mocked Jest suites; `test:int` is a legacy name. `verify:live`, `verify:atlas-rag`, and `smoke` use live configured services and may incur provider usage. The Atlas RAG script writes one uniquely tagged synthetic vector and deletes only that marker in `finally`. Browser end-to-end testing requires a browser-enabled environment and should use synthetic accounts/files that are removed by exact account-scoped cleanup.

For endpoints and session behavior, see [API.md](./API.md). The application architecture, data ownership rules, and known deployment constraints are in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Browser verification on Windows

Build the application and use two PowerShell terminals. Next development output is stored in `.next-dev` and production output in `.next-production`.

```powershell
yarn build
yarn start --hostname 127.0.0.1 --port 3418
```

```powershell
$env:RESEARCHIQ_E2E_PORT = "3418"
node scripts/browser-e2e.mjs
```

The harness uses installed Microsoft Edge and Node.js with a global WebSocket implementation (verified on Node 24). It exercises live providers and uses synthetic accounts and documents.
