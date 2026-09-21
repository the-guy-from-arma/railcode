# Phase 4: Agent Mode

Agent Mode now lives inside the ThunderLink AI chat shell. Open **Agent Mode** in the sidebar (or `/agents`), enable an approved connection in Settings if needed, explicitly select the services for this task, choose an allowed task model, and submit. Saved tasks appear beneath conversations. Users can return to Chat while a task runs, reopen its observed progress and final answer, or stop it. The recent list contains the latest 20 tasks; the owner-scoped detail API also retrieves older known task IDs.

This reuses `agent-runtime.mjs`, `agent-service.mjs`, `agent-store.mjs`, and the existing MCP client. It does not create another execution engine. Only operator-approved `AGENT_MODELS` participate: ordinary chat Auto and unverified models are not silently granted tool access. Progress is based on actual connection/model/tool events, never private reasoning or fabricated actions.

The gateway worker continues tasks independently of the browser. Existing bounds remain: six inference steps, twelve tool calls, 24,000 characters of model/tool context, five minutes, one active task per account, and 30 active tasks globally. Admission now uses a PostgreSQL transaction/advisory lock, so concurrent inserts cannot race past the queue cap. Suspension is rechecked during admission; model locks, roles, account state and connection opt-in are checked between steps/tools. Cancellation wins over a late final answer. Abandoned tasks are marked interrupted, not automatically replayed.

No new database schema is required. Existing task records remain compatible. `GET /api/agents/:id` scopes the result to the signed-in owner. Existing list/start/cancel routes remain supported. `/agents` now serves the main shell; the old standalone assets remain for compatibility.

This phase supports approved read-only MCP tools. It does not add personal OAuth, arbitrary server URLs, write actions, local computer control, or automatic task replay. Chat files and saved memories are not automatically forwarded into agent tasks. A task is a self-contained request; start another task for a new request. One gateway worker runs per process; dedicated distributed workers and checkpoint recovery remain future work.

## Validation

- All 57 automated tests pass, including real MCP SDK handshake fixtures, allowlists, schema validation, bounded loops, revoked permissions between tools, context bounds, task detail ownership and admission errors.
- An isolated PostgreSQL-compatible SQL rehearsal covers repeatable DDL, ownership, unique active tasks, claim/events/results, cancellation winning over completion, the queue cap and account deletion cascade. This is not a multi-replica load test.
- The actual UI was checked at desktop and 390px mobile width with a local runtime/database fixture: explicit connection selection, task submission, persisted progress/results, chat switching, reload, and cancellation.
- Before release, disposable production accounts verified an actual Lightning → Microsoft Learn MCP search → final answer, duplicate-task rejection, cancellation and ownership isolation. Both test accounts were removed. Post-deployment verification of the new shell/detail route is pending.
