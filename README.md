# ThunderLink AI / RailCode

ThunderLink AI is the public browser/PWA product in this shared RailCode repository. Retained Windows desktop adapters are future integration foundations; the public desktop download is disabled. See THUNDERLINK-PLATFORM-ROADMAP.md for the assessed architecture and THUNDERLINK-AUTO.md for automatic routing.
Open https://railcode-production.up.railway.app and create a free account. No access key, model download, or local Ollama installation is required.

## Accounts and conversations

Email/password registration and sign-in use PostgreSQL. Passwords are salted and scrypt-hashed; opaque 30-day sessions are stored hashed in PostgreSQL. Web sessions use Secure, HttpOnly, SameSite cookies. Desktop sessions use Windows credential encryption. Conversations belong to the signed-in user and sync between clients, with optimistic version checks preventing silent overwrites. The database uses a dedicated Railway volume and private networking.

Email verification and automated recovery email delivery are not implemented. Administrators can issue single-use password reset links. No emails are sent. Authentication has rate limits; chat permits one active response per conversation, two simultaneous responses per worker, with aggregate gateway capacity based on the number of workers, and a configurable daily fair-use limit (default 200 model calls). Desktop tool-loop steps count as model calls. Hosting costs are paid by the service owner.

## Curated models

Only models listed in the server's PUBLIC_MODELS JSON appear in the public dropdown or may be used by public accounts. Each entry has name, label, tools, and vision fields. Model installation, Hugging Face search, and download status endpoints require the server-only ACCESS_KEY. The key is never shipped to public clients.

The main gateway routes prefixed models to private model services configured by MODEL_BACKENDS. Each new model service has its own /data volume. Ollama listens on loopback. The Hugging Face service uses the Hub Python SDK and Xet to import a public, single-file GGUF; arbitrary checkpoint formats and gated repositories are not supported.

Railway Hobby currently allows ten volumes in this project, each 5 GB; 8 GB is the service RAM limit. A volume cannot be pooled across model servers to fit a larger model. CPU inference can be slow. Larger models require more memory and storage.

## Retained desktop foundations (not currently released)

The following describes the retained adapter design, not current end-to-end browser/desktop parity. The current renderer uses browser APIs and the public gateway strips client tools; IPC integration and authorization must be restored and tested before distributing a desktop build.

Open the Windows portable executable and sign in to the same account. Open a project to enable file tools. Local project files remain on the computer; prompts, relevant file excerpts, and tool outputs are sent to the selected Railway model. Conversations, including text tool results, are saved in PostgreSQL.

Desktop control is off by default. Enabling it allows the local CUA Desktop Operator CLI to inspect window titles and accessibility text. Vision models additionally receive screenshots. Each action requires review; the tool observes before acting and observes again after the action. Screenshots are temporary local artifacts and are not stored in conversation history. The packaged Python runtime operates the desktop only; it does not run models.

The CLI/core is the unmodified AGPL-3.0 component from https://github.com/Marways7/cua_desktop_operator_cli_skill at c91c99b69116fad746d8fbe4917918dee8837cf0. Complete source, license, and upstream build/setup instructions are included in operator-source and in the packaged application's resources/operator/source. See THIRD-PARTY-NOTICES.md.

File writes and shell commands also require review. File tools restrict paths to the chosen project; shell commands and desktop actions run with the user's Windows permissions and are not OS-sandboxed. Stop cancels model requests and operator subprocesses and declines pending approvals; an already-approved shell command may run until its 60-second timeout. The agent loop has a 30-step limit.

## Development and deployment

Node 24: npm ci, npm test, npm start. Windows builds use npm run dist. Prepare operator-runtime/python with the embeddable Python 3.13 runtime and the packages in operator-source/requirements.txt; enable site and add ../source plus ../../operator-source in python313._pth. The build bundles Python and complete operator source as resources. No runtime dependency installation is needed by end users.

Railway: connect main to the repository; mount /data; set ACCESS_KEY, MODEL, PORT=8080. Main also needs DATABASE_URL, PUBLIC_ORIGIN, MODEL_BACKENDS, and PUBLIC_MODELS. PostgreSQL schema initializes on startup. Cross-project workers use authenticated HTTPS endpoints; Ollama itself listens on loopback. PostgreSQL uses private networking from the gateway. A healthy gateway does not imply every model has finished downloading.

This is an independent implementation inspired by https://github.com/ilysenko/codex-desktop-linux, not OpenAI's application or full feature parity. Automatic updates, rich diff editing, worktrees and scheduling are not implemented. A bounded server-side read-only MCP agent pilot is implemented; see AGENTS-PILOT.md. Desktop automation requires an interactive Windows session and remains dependent on model capability.
Prepare the bundled desktop operator for a reproducible Windows build with
`node deploy/prepare-operator.mjs` before `npm run dist`. The Python archive is
SHA-256 pinned, and operator dependencies are pinned in operator-requirements.lock.txt.
The public Windows download at /download/windows is currently disabled;
only the administrator may upload a release, and the server verifies its SHA-256.

Responses stream to the browser and desktop as tokens arrive. Loading and reasoning show elapsed time; Stop cancels the upstream request. CPU threads are capped at the container quota (at most eight) instead of host core count. Models remain warm for 30 minutes.

## Conversation files

Signed-in users can attach text, code, PDF, DOCX, PNG and JPEG files using the + button. See [THUNDERLINK-FILES.md](THUNDERLINK-FILES.md) for supported formats, privacy, extraction limits, storage configuration and tests.

Opt-in saved memory is available under Settings → Memory. Users create and manage short facts; only relevant facts are selected for chat. See [THUNDERLINK-MEMORY.md](THUNDERLINK-MEMORY.md) for ownership, limits, privacy and verification status.
