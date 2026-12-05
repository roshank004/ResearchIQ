# ResearchIQ

ResearchIQ is a Windows-friendly full-stack research assistant built with Next.js, TypeScript, LangGraph.js, MongoDB Atlas Vector Search, OpenRouter, and Tavily. Docker is not required.

## Features

- Public landing page, registration/login, protected research workspace, history, documents, MCP tools, and settings.
- Quick, deep, document, and hybrid LangGraph research with live Tavily search, optional user-scoped Atlas retrieval, numbered citations, and SSE progress/token events.
- PDF, DOCX, TXT, and Markdown ingestion, chunking, OpenRouter-compatible embeddings, semantic search, duplicate detection, and ownership checks.
- Official MCP TypeScript SDK server/client with per-user scoping, dynamic discovery, tool allowlisting, and execution logs.
- Follow-up questions, persistent research sessions, and PDF report export.

## Windows setup

Use Node.js 20+ and Yarn 1.22.22. Copy `.env.example` to `.env`; enter credentials manually. Do not commit `.env`.

```powershell
yarn install --frozen-lockfile
yarn atlas:index
yarn typecheck:frontend
yarn typecheck:backend
yarn test
yarn test:int
yarn lint
yarn dev
```

Open `http://localhost:3000`. Build production with `yarn build`, then run `yarn start`. The Next build creates worker processes; run it in a normal PowerShell environment if a restricted development sandbox denies process creation.

## Atlas

Configure the `researchiq.documents` collection and `vector_index` with 1536-dimensional cosine vectors on `embedding`, and filter paths `user_id` and `document_id`. `yarn atlas:index` creates a missing index without dropping existing data. See [README-RESEARCHIQ.md](./README-RESEARCHIQ.md) for the exact index JSON and credentials.

## Verification

`yarn test` and `yarn test:int` use mocked external services; the latter name is inherited and does not perform live integration. `yarn verify:live` contacts OpenRouter, the embedding endpoint, Tavily, and Atlas. `yarn verify:atlas-rag` inserts and then deletes a uniquely marked synthetic vector record. `yarn smoke -- "your research question"` runs the configured LangGraph workflow.

See [API.md](./API.md), [ARCHITECTURE.md](./ARCHITECTURE.md), and [README-RESEARCHIQ.md](./README-RESEARCHIQ.md) for API behavior, architecture, and Windows/deployment notes.
