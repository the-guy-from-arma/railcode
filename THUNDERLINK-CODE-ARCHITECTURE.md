# ThunderLink Code architecture

Inspection baseline: RailCode `f134cf4`, 2026-09-21. ThunderLink AI is this same repository, as confirmed by the owner; storefront, CAD and Cloud are separate products. This document describes the inspected implementation and the desktop boundary being built, not completion of the ten-phase roadmap.

## Existing systems

* `server.mjs` is the Railway HTTP gateway. `accounts.mjs` uses PostgreSQL, scrypt passwords and hashed opaque sessions. Desktop login already returns a bearer session when `X-Railcode-Client: desktop` is sent. Account suspension and role/model restrictions are server-enforced.
* `ui/` is a vanilla JS web/PWA, with conversations, profile, personal memory, attachments, voice, administration and usage. It no longer consumes the retained Electron preload. Keep its behavior independent of desktop releases.
* `auto-chat.mjs`, `auto-router.mjs`, `model-inventory.mjs` and `provider-stream.mjs` implement hosted model discovery, capability routing, bounded fallback and streaming. Ordinary public chat deliberately strips client tools. A desktop agent cannot use the old `desktop/main.cjs` loop successfully through that endpoint; do not embed the gateway ACCESS_KEY to bypass it.
* `agent-runtime.mjs` supplies a six-step/twelve-call tool loop. `agent-service.mjs` and `agent-store.mjs` persist owner-scoped tasks, events and approvals in PostgreSQL. `personal-mcp.mjs`, `connection-network.mjs`, `connection-validation.mjs` and `connection-store.mjs` implement private HTTPS MCP connections, isolated schema checks, DNS-pinned requests, encrypted credentials and revocation. Reuse these contracts instead of inventing another account or MCP system.
* `desktop/main.cjs`, `preload.cjs`, `tools.cjs` and `operator.cjs` are the retained RailCode prototype. It has a folder picker, encrypted bearer token, a small reviewed tool set and opt-in operator, but no working current renderer, editor, terminal UI or persistent project sessions. Its filesystem check must be hardened against Windows aliasing and approval-time changes.
* `operator-source/` is AGPL-3.0. Existing root packaging bundles it plus Python. ThunderLink Code's initial separate package excludes this component; integration/distribution terms require a Phase 9 decision. No operator code is copied into the new workspace.
* Voice runs through `voice-gateway.mjs` and separate Python speech workers. Admin, model roles, usage, attachments and memories already have dedicated modules and tests. Railway monitoring is optional and deferred. Desktop Phase 1 does not add a second voice/admin/database stack.
* Root `Dockerfile`/`railway.json` deploy gateway and Ollama workers; `speech/` is separate. Root Electron Builder currently produces a Railcode portable executable. Desktop dependencies and packaging will be isolated under `desktop/code/` so server dependencies and web deployments are unaffected.

## Desktop boundary

Dedicated sandboxed local renderer → narrow validated preload methods → trusted Electron main → scoped workspace, Git subprocess adapter, terminal lifecycle, encrypted auth and atomic local state. No Node, filesystem, arbitrary HTTP, credentials or generic shell-exec API is exposed to the renderer. Manual terminal input goes only to a user-started project terminal, whose shell has the Windows user's permissions; this is not an OS sandbox.

The selected canonical project is the boundary for file APIs. Reject traversal, alternate data streams, device names, links/junctions and protected credentials/metadata. Compare content hashes on save so external edits are not silently overwritten. Opening a project does not run its scripts or automatically transmit its files. Git reads disable external diffs, textconv, hooks and optional index locks.

App settings/window state and per-project tabs/drafts/conversations live under Electron userData, separate from the project and web storage. Writes are serialized and atomically replaced; retain a recovery copy. Bearer sessions use Windows-backed Electron safeStorage and never reach renderer state. Auth requests are fixed to `https://ai.thunderlink.online` and refuse redirects.

Monaco and xterm are local bundled assets; node-pty owns the PowerShell ConPTY process. Terminal buffers and IPC input are bounded. Close/project switch terminates owned terminals. Git and terminal executables are resolved from trusted installation locations, not the opened project.

Later phases add the local tool adapter to the shared bounded agent loop, an authenticated inference contract, exact-content checkpoints, retrieval and isolated worktrees. Mode/tool authorization is application code, never merely prompt text. Remote transmission requires an explicit task and excludes credential files by default.

## Phase 2 implementation

`code-protocol.mjs` defines fixed mode-specific tools and validates arguments on both sides. `code-gateway.mjs` provides account-authenticated `/api/code/models` and `/api/code/infer`; it never executes desktop tools. Eligible models are installed, role-permitted and unlocked entries from `CODE_MODELS` (falling back to the existing `AGENT_MODELS` allowlist). The gateway derives tool definitions itself, replaces client system messages, bounds context/results, enforces inference capacity and normal account usage, and drops private reasoning fields. Ordinary web chat retains its original tool restrictions.

`desktop/code/coding-task.cjs` uses the existing `agent-runtime.mjs` six-step/twelve-call loop. A step may retry inference once after a rejected generated tool request, without executing it or relaxing validation. Its local `code-tools.cjs` adapter validates paths, arguments, mode and hashes independently of model instructions. Ask/Plan/Review only expose read tools. Code exposes explicit one-use reviewed mutations and timed commands. Approvals expire and are cancelled by Stop; revocation is checked between steps and after approvals. Local task events and interrupted states persist with their conversation. No administrator key, worker key or MCP credential is shipped to the renderer or desktop package.

Production `CODE_MODELS` was configured to use the already-installed Thunder and Tornado workers separately from the web MCP agent allowlist. Thunder passed real repository Ask/Plan/Code acceptance. Lightning completed an approved edit/command but failed meaningful planning checks, so it is not part of the desktop coding allowlist. Both stronger workers passed native tool-call schema probes; Tornado has not yet passed the full task acceptance suite. Capability-based multi-step fallback remains Phase 8 work.

Repository context is read only in response to an explicit task. Protected file paths and detected embedded credentials are excluded; tool output is bounded and common credential forms are redacted. This is a conservative filter, not a guarantee that arbitrary files contain no sensitive content. Commands are separately approved and run with the user's privileges, not in an OS sandbox. Checkpoints, advanced recovery, native OS confinement and isolated worktree tasks remain later phases.

## Reference review

Read upstream README, available package metadata and LICENSE files on 2026-09-21. Reference projects are architectural inspiration only; no source is copied. Findings: main/preload isolation (Roxy); editor/terminal/task separation (Async); permissioned action loop and checkpoints (Cline); tool registry/orchestrator separation (Codex tools module); one worktree per task (Helmor/Switchboard); durable sessions and MCP adapters (Ripperdoc/cdesktop). Do not introduce mandatory paid-provider SDKs just because a reference uses them.

| Project | Primary source | License observed / decision |
| --- | --- | --- |
| Codex CLI | https://github.com/openai/codex | Apache-2.0; inspiration only |
| Roxy | https://github.com/roxy-gg/roxy | MIT; inspiration only |
| Async IDE | https://github.com/ZYKJShadow/Async | Apache-2.0; inspiration only |
| Ripperdoc | https://github.com/quantmew/ripperdoc | Apache-2.0; terminal project found, distinct Desktop identity unverified |
| Claxedo | https://github.com/kyashrathore/Claxedo | MIT; inspiration only |
| BetterCode | https://github.com/Nolikzero/better-code | Apache-2.0; inspiration only |
| cdesktop | https://github.com/cdesktop-ai/cdesktop | Apache-2.0; inspiration only |
| AgentCodeGUI | https://github.com/UnrealFactory/AgentCodeGUI | MIT; inspiration only |
| Switchboard | https://github.com/tejasnafde/switchboard | MIT; Electron project selected among ambiguous names |
| Codeon | https://github.com/boona13/codeon | AGPL-3.0; no reuse |
| Marven | https://github.com/ahomsi0/Marven | AGPL-3.0; no reuse |
| Agent Code | https://github.com/Juliusolsson05/agent-code | MIT; inspiration only |
| Zero | https://github.com/Zekiog/ZERO | MIT; name ambiguous, terminal project reviewed |
| OpenHands | https://github.com/OpenHands/OpenHands | MIT root license; no source/subcomponent reuse |
| Cline | https://github.com/cline/cline | Apache-2.0; inspiration only |
| Helmor | https://github.com/dohooo/helmor | Apache-2.0; inspiration only |
| Mastra Code UI | https://github.com/mastra-ai/mastra | Mastra project found; exact Code UI identity/license unverified, no reuse |
| Ropcode | Search did not establish an unambiguous repository | No reuse; do not guess a license |

Actual editor/terminal dependencies are separately recorded in THIRD-PARTY-NOTICES.md. Reference review is not a full audit of every upstream repository or dependency.

## Phase 3–4 implementation

`checkpoints.cjs` stores durable pre-action state outside the repository, then records before/after text changes per coding task. The existing tool adapter wraps approved writes and commands; editor mutations and reviewed Git operations cannot run concurrently with a coding task. Reverts compare exact current hashes and preserve pre-task user contents and the Git index. Interrupted finalization fails closed. `git-review.cjs` uses fixed argument arrays, literal pathspecs, no-filter staging and single-use fingerprint-bound plans; the Electron main process supplies native confirmation. `renderer/review.js` uses bundled Monaco diff editors with task grouping and line counts.

`intelligence.cjs` builds a bounded local index using Git's tracked/unignored inventory or guarded directory traversal. It persists metadata, caches for 60 seconds, ranks paths/symbols against the task and rereads selected context through credential checks. Memory reuses the atomic project state store. The context is ordinary untrusted task content, not higher-priority system instructions. Automatic dependency/framework detection initially covers package.json; symbols are heuristic.

`lsp.cjs` launches only the bundled `json-lsp-server.cjs`, with a minimal environment and no shell. It implements bounded JSON-RPC framing, timeouts, serialized validation, at most 30 open documents and result limits. The upstream MIT JSON server receives no file/network schema services. Project paths are validated before didOpen/didChange; server-to-client requests cannot write files or fetch schemas. The renderer gets only bounded diagnostics, with no process control API. Additional language servers remain future work.

No desktop-phase change requires a Railway deployment. The public AI website, model workers and existing account infrastructure retain their current contracts.

## Windows release preview (0.4.1)

The Windows application and installer use desktop/tb-code.svg and its transparent PNG export. Executable resource editing is enabled; the extracted 32px Windows icon has transparent corners. Both NSIS and portable packages build successfully. The actual 0.4.1 application restored the existing encrypted session and project/chat state.

The PWA sidebar announces ThunderLink Code. GET /api/code-release returns current release metadata without caching. GET /api/code-release/download checks the current account on every request; only dev, developer and administrator accounts can download. Assign developer roles through the existing admin account management. No account receives a new role automatically.

PUT /api/admin/code-release requires the server publisher credential, a monotonically increasing semantic version, minimum supported version and SHA-256. Uploads are bounded to 256 MiB and checked before an atomic manifest replacement. Installers live in RELEASE_DIR (default /data/releases on the existing persistent volume); keep one gateway replica for this filesystem publisher. Old version files are retained for operator rollback and need storage management. A Git push alone does not publish a Windows binary: build/test the installer, then run desktop/publish-code.mjs with THUNDERLINK_RELEASE_KEY supplied privately. The PWA download URL immediately resolves the published version; open pages refresh their preview link on focus and each minute.

Desktop update checks run at startup, on focus and every 15 minutes. The footer reports an available or required update according to the release minimumVersion. Clicking opens the fixed ThunderLink AI site for an authenticated developer download. Installation is user-driven; there is no automatic remote executable launch. Existing portable builds predating 0.4.1 require a one-time manual replacement. The assisted NSIS installer detects its registered existing per-user installation and asks before replacement, using the same app ID and preserving AppData. It does not overwrite a portable EXE in an arbitrary folder.

Validation: 94 automated tests passed, including real release streams, corruption/rollback rejection, role authorization and numeric version policy. Both x64 packages built; package metadata is 0.4.1 and the window icon was visually inspected. Full installer upgrade and clean-machine validation remain pending. The development installer is unsigned; signed automatic updates and clean-machine certification are still Phase 10 work.
