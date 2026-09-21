# ThunderLink Memory — Phase 3

Memory is separate from conversations, profiles, files and agent tasks. Users explicitly save short facts in **account menu → Settings → Memory**. No conversation harvesting or model-driven writes are enabled. Memory starts **off**. Saving a fact does not turn it on; users choose “Use saved memories in chat.”

## Behavior and limits

- Create, view, edit/replace, delete one, delete all, enable or disable. Disabling preserves saved facts but stops their selection for new requests.
- Up to 50 memories per account, 80 characters per title, 500 per fact. Titles are unique per account without case sensitivity; edit an existing fact to replace it.
- Retrieval matches distinct words from the last two user messages (bounded to 8,000 characters) against titles and content. Common English conversational words are excluded. Title matches weigh more; recency breaks ties.
- Only positively matching memories are selected, up to three, within a 2,000-character selection budget including overhead. No match means no memory added. This is lexical retrieval, not semantic search: synonyms, languages without word boundaries and vague requests can miss relevant facts.
- Selected facts enter the prompt as labeled **user context**, below the system identity and before the current request. They cannot grant tools or override permissions. Current instructions take precedence. Memory is included in the existing context budget rather than appending every stored fact.
- Signed-in Auto and manual chat use memory; voice transcripts use the same chat route. Auto rereads memory before each fallback attempt. Guest chat, internal worker authentication and the existing separate agent pilot do not retrieve account memory. Agent integration is a later phase.
- No extra model inference or external memory service is used. There are no new Railway credentials or required variables.

## Storage and ownership

`memory-store.mjs` supplies the PostgreSQL adapter. Additive migration `003-user-memory` uses a transaction and the shared migration advisory lock. `memory_preferences` stores user ID, enabled flag and revision. `user_memories` stores user ID, title, content, revision and timestamps. Both reference the account with cascading deletion. Existing conversations and profiles are unchanged.

Reads and writes are scoped to the authenticated user. Mutations lock that account row, reject suspended accounts and serialize quota accounting. Update requests include a revision; stale edits and stale preference updates return 409 instead of silently overwriting another device. Memory writes have a 100/hour account limit. All HTTP responses inherit private no-store headers; normal session and origin checks apply. An internal administrator token alone cannot access the memory API.

## API

- `GET /api/memory` → `{enabled, revision, memories}`.
- `POST /api/memory` with `{title, content}` → saved memory.
- `PUT /api/memory/:id` with `{title, content, revision}` → updated memory.
- `DELETE /api/memory/:id` → remove owned memory.
- `DELETE /api/memory` with `{confirm:"delete-all-memories"}` → clear owned memories, preserve the preference.
- `PUT /api/memory/preferences` with `{enabled, revision}` → updated preference.

The browser never provides an owner ID for authorization. Unexpected privilege fields are discarded. Memory text renders with `textContent`, not HTML. Sign-out clears the local memory panel; no memory is placed in local storage or the service-worker cache.

## Privacy and operational limits

Deletion prevents future retrieval, but cannot recall a prompt already sent to inference. Existing answers, active requests, database backups and the existing 30-day inference records can retain previously supplied facts. UI deletion and settings copy explain this. Current administrative inference review may see memory included in prompts; no new admin memory directory or telemetry copy was added. Avoid saving passwords or secrets.

The additive tables permit rollback to the previous application without deleting stored memory. This first version does not expire facts, infer facts from chats, automatically save model answers, summarize an entire history, or connect memory to MCP tools.

## Verification

55 unit/integration tests pass, including validation, request limits, opt-out, relevance/count/context bounds, user-role context separation, account-only API access and opt-out before Auto fallback. Isolated PGlite rehearsal runs the actual store SQL to verify migration replay, defaults, owner isolation, revisions, duplicate titles, the 50-item cap, suspended writes, clear-all and account cascade. It is PostgreSQL-compatible testing, not a multi-replica database stress test.

Browser fixture verified creation, editing, enablement, reload persistence, deletion confirmation and desktop/390px layout using the actual memory store.

Production verified on 2026-09-21, build **0.0.0026**, implementation commit `a41b6c48fc103d88d4ddf80ec53e59dd868abfab`. Fresh accounts verified disabled defaults, persistent storage, validation, cross-account isolation and refusal of internal-token-only access. Actual Auto inference recalled a unique saved fact and excluded an unrelated fact. Manual inference used its edited replacement; stale revisions returned 409. Inspection of those test accounts' recorded inference prompts confirmed disabled and deleted memories were absent from subsequent requests. Clear-all remained account-scoped. Both disposable accounts were removed. These are verified text-chat checks; physical-device voice input was not retested for this phase (it uses the same chat path).
