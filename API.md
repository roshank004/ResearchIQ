# ResearchIQ API

All private endpoints require the `researchiq_session` HTTP-only cookie. Mutation endpoints require a same-origin `Origin` header. JSON errors use `{ "ok": false, "error": "..." }`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register `{name,email,password}`; password must be at least 12 characters. Creates a session. |
| POST | `/api/auth/login` | Authenticate `{email,password}` and create a session. |
| POST | `/api/auth/logout` | Revoke the current session and clear the cookie. |
| GET | `/api/auth/me` | Return the current safe user profile or `null`. |
| GET/PATCH | `/api/settings` | Read/update preferred OpenRouter model, default mode, and theme. |
| GET/POST | `/api/research` | List up to 100 owned sessions; start an SSE research stream with `{query,mode,model?,documentIds?}`. Modes: `quick`, `deep`, `document`, `hybrid`. |
| GET/PATCH/DELETE/POST | `/api/research/:id` | Read owned conversation; rename with `{title}`; delete with `?confirm=DELETE`; continue with `{query}` and SSE. |
| GET | `/api/research/:id/pdf` | Download an owned completed report as PDF. |
| GET/POST/PUT | `/api/documents` | List owned document records; upload multipart field `file`; semantic-search with `{query,documentIds?}`. |
| GET/DELETE | `/api/documents/:id` | Read owned metadata; delete with `?confirm=DELETE`. |
| GET/POST | `/api/mcp/tools` | Discover allowlisted MCP schemas; invoke with `{name,arguments}`. |

## SSE events

Research streams emit `session` (`id`), `progress` (`node`,`status`), `plan` (`steps`), `token` (`text`), `sources` (count), `complete` (report and citations), `cancelled`, or `error`. Closing/aborting the client request signals cancellation to the graph loop; completed turns and their sources are persisted under the session owner.

## Document constraints

Accepted extensions are `.pdf`, `.docx`, `.txt`, `.md`, and `.markdown`; maximum size is 10 MiB. PDF page numbers are preserved when available. Duplicate content is rejected per user by SHA-256 checksum. Search results are filtered with Atlas `user_id` and, when provided, `document_id` filters.
