# Personal connections and agents

Settings → Connections starts empty for every account. The old operator MCP_CONNECTIONS catalog is no longer exposed or accepted by Agent Mode.

## Using the system

1. Add a public HTTPS Streamable HTTP MCP URL, or select GitHub.
2. Choose no authentication, a personal access token, or OAuth. GitHub currently uses the user's fine-grained personal access token; restrict it to required repositories and permissions. No platform GitHub credential is shared with users.
3. Discover tools (or sign in with OAuth), select up to 20 tools, enable the connection, and save permissions. Discovery resets grants and disables the connection until reviewed again.
4. Create a private agent with a model, instructions and 1–3 enabled connections, or use Custom task in Agent Mode.
5. Start a task. Review its actual tool name and arguments, then approve once or deny. All tools require approval, including tools advertised as read-only: server annotations do not grant authority.

GitHub / JSON import previews `mcpServers` entries with remote `url` values. GitHub files are resolved to an immutable commit before reading; the preview displays that commit. An optional private-repository token is used only for that import request. Commands, args, environment variables and headers are rejected. Imported connections are disabled until configured and reviewed.

## Boundaries

- This release connects hosted MCP endpoints. It does not clone/build/run arbitrary GitHub repositories, launch stdio servers, or execute user code on the shared Railway web service. Source-only servers must be deployed separately with isolation before adding their HTTPS endpoint.
- OAuth supports standard discovery, PKCE and dynamic client registration. Providers requiring a pre-registered client need a separately configured integration or their personal-token option. GitHub one-click OAuth app registration is not included.
- Connections and agent definitions are private to the account. Saved agent instructions do not change server-enforced model roles, grants or approvals.
- Tasks have a five-minute deadline (including approval time), up to six inference steps and twelve tool calls, one active task per user, twenty starts per hour and a thirty-task queue cap. The current gateway worker processes one task at a time. Restarted runs are marked interrupted and never replayed automatically.
- Disabling, deleting, rediscovering or changing permissions invalidates queued/running task configuration. Agent edits/deletion also invalidate its active configuration. Already-sent remote requests may complete. Revoking the remote provider's token is separate from deleting it here.
- Remote tool output is untrusted context. Results are text-only and bounded. No existing chat, file or memory context is automatically added to tasks.
- Third-party input/output schemas are compiled and validated in memory-limited worker threads with a two-second deadline. The SDK's synchronous output-schema validator is replaced by this bounded validation before any tool result is used. Tasks retain a 24,000-character context budget; selecting many large tool schemas can require reducing the tool selection.

## Storage and deployment

Migration `004-personal-connections` creates owner-scoped connections, agents, OAuth attempts and action approvals; task configuration snapshots are stored in PostgreSQL. Account deletion cascades these records.

Credentials use AES-256-GCM with random IVs and account/connection IDs as authenticated data. APIs do not return ciphertext or plaintext credentials. OAuth state is account-bound, revision-bound, single-use and expires after ten minutes. Credentials are issuer-bound; PKCE/discovery state persists across redirects. Compare-and-swap credential writes prevent stale refreshes overwriting newer state.

Set `CONNECTIONS_ENCRYPTION_KEY` to a stable random value of at least 32 characters. When absent, a domain-separated SHA-256 key is derived from the existing high-entropy `ACCESS_KEY`; production can deploy without a new credential. Preserve the active key. Changing the encryption key or the fallback ACCESS_KEY makes stored credentials unreadable and requires reconnecting services. A future rotation must re-encrypt records, not silently change this setting.

OAuth callback: `https://ai.thunderlink.online/api/connections/oauth/callback`. Endpoints and OAuth destinations must use public HTTPS, port 443, without URL credentials. DNS addresses are checked and pinned to the outgoing socket, private/metadata/loopback networks are refused, redirects are rejected, and responses have a 1 MB wire cap. Proxy environment variables are not used. Compressed responses are refused. Deployments behind restricted egress must allow chosen public MCP/OAuth services.

## Validation

- Automated connection tests cover destination validation, credential ownership/tampering, configuration import, issuer isolation, MCP handshake and schemas, approval revocation, and a restarted OAuth/PKCE round trip.
- PostgreSQL-compatible rehearsal verifies repeatable migration, ownership, optimistic revisions, one-use OAuth state, saved agents, approval decisions, disconnection and account-deletion cascade.
- Local browser test covers create/discover/grant/save-agent/start/approve/completion; mobile Settings checked at 390×844.
- Real public MCP discovery succeeds through the pinned-DNS network adapter. This is a disposable verification connection, not an automatically enabled service.
