# ThunderLink AI agent pilot

Phase 4 integrates this runtime into the main chat shell through sidebar **Agent Mode** and `/agents`. See `THUNDERLINK-AGENT-MODE.md` for interface behavior and validation. Task admission now serializes the 30-task cap in a transaction; the cap is no longer a racy admission threshold.

The `/agents` page supports real MCP Streamable HTTP tool discovery and bounded tool execution with Ollama. Administrators can use operator-configured tools. Signed-in members can opt into approved public read-only connections in Settings → Connections, save, and open Agent tasks. A public connection must have `public: true` and no `tokenEnv`; operator credentials are never shared with members. Tasks, results, and progress live in PostgreSQL and continue when the browser closes. The worker currently runs alongside the gateway (one task at a time per gateway process). A server interruption marks abandoned tasks interrupted after six minutes; it does not replay tools automatically.

## Railway configuration

Set these only on the main application service:

* `AGENT_MODELS`: comma-separated existing public model IDs that have passed tool-calling checks.
* `MCP_CONNECTIONS`: JSON array of operator-reviewed connections. URLs must use HTTPS, without embedded credentials, query strings, or fragments. This is trusted deployment configuration, never a user-supplied URL field.
* Optional credentials: use a separate `MCP_<NAME>_TOKEN` variable and reference its name as `tokenEnv`. Never put a token into the connection URL, browser, repository, or prompt.

Example without credentials:

```json
[{"id":"learn","label":"Microsoft Learn","url":"https://learn.microsoft.com/api/mcp","public":true,"readOnlyTools":["microsoft_docs_search","microsoft_docs_fetch","microsoft_code_sample_search"]}]
```

The allowlist is an operator policy, not proof a tool is safe: review each tool and endpoint before enabling it. Tools not on this list are not exposed to the model or callable. Redirects are refused, arguments are schema-validated, calls time out after 30 seconds, and only bounded text results enter model context. MCP sampling and elicitation are not enabled. No local shell or filesystem tools are exposed.

Each task is limited to six inference steps, twelve tool calls, five minutes, and one active task per account. The queue has a 30-task admission threshold. Every inference step consumes the account's daily request allowance and records usage. Model lock, account suspension, connection opt-in, role permissions, and cancellation are rechecked between steps. Cancellation cannot undo a tool action already accepted remotely. Use read-only credentials and endpoints during the pilot. Operator credentials are restricted to administrators.

## Identity

`identity.mjs` supplies ThunderLink AI / Thunder Buddies Studios product identity, cloud/browser context, public model label, and truthful capability boundaries. Ordinary and guest chats have no execution tools. Agent tasks receive the actual tool names. The identity does not falsely claim the studio trained underlying models or that a model is conscious. System instructions improve consistency but are not a guarantee against model hallucination.

## Follow-on work before public agents

Per-user OAuth and encrypted credential storage; explicit approval/resume for write actions; isolated code/browser workers; durable checkpointing and a dedicated queue worker; broader tool-reliability evaluations; cleanup/retention policies for task records. This pilot is not a general-purpose autonomous coding or desktop agent.

## Validation

`node --test test/*.test.cjs` covers identity, real SDK handshake using a fixture, tool allowlists/schema validation, execution loop, cancellation, permissions, and step limits alongside existing chat tests. Live connections and models must also be tested before adding them to the enabled lists.
