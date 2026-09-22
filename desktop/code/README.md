# ThunderLink Code development

Windows x64, Git for Windows, Node 24 and npm are required. From the repository root:

```powershell
npm ci
npm ci --prefix desktop/code --ignore-scripts
npm run code:start
```

The pinned node-pty package includes its Windows x64 N-API prebuild. This package uses those binaries, not an unverified ABI rebuild. Monaco, xterm and all renderer assets are local; no CDN is needed.

```powershell
npm test
npm run code:test:terminal
npm run code:pack
npm run code:dist
```

`code:pack` produces the unpacked Windows application. `code:dist` produces `release/code/ThunderLink-Code.exe`. Close the application before repackaging. The portable executable is an unsigned development preview, not a signed 1.0 release or installer.

The app uses the existing ThunderLink account service. Sign in through the bottom-left account menu. Tokens remain in the main process and are encrypted by Electron safeStorage. Projects, drafts, local coding conversations, window state and settings live under `%APPDATA%/ThunderLink Code`; moving/updating the portable executable preserves them.

Choose project → New project → Add opens a native directory picker. A project uses one source root. Files, Changes and Terminal open the workspace beside the conversation. Git is read-only at this phase. File APIs exclude credential files, Git metadata, links/junctions and paths outside the root. External edits cause a save conflict instead of silent overwrite. Terminal commands run with the Windows user's permissions; the project directory is their starting location, not an operating-system sandbox.

For automated backend fixture tests, `THUNDERLINK_CODE_DATA` may point at a disposable absolute data directory. Never point verification at a user's real source tree. The terminal acceptance check creates and removes its own temporary directory and verifies actual PowerShell processes exit.

Known foundation limits: Windows x64 only; text files up to 1 MiB, 30 tabs and 100 local conversations per project; bounded literal search; only empty directories can be deleted; no cloud sync of local project drafts. Filesystem checks do not defend against a hostile external process racing directory replacements at the OS level. Signing, installer, secure update service and clean-machine certification remain Phase 10 work.

## Coding preview (Phase 2)

Choose Ask, Plan, Code or Review beside the composer. Ask, Plan and Review expose only project read/search/Git tools. Code additionally exposes file changes and PowerShell commands. Each change or command presents a one-use approval showing its path and before/after contents or exact command. Decline executes nothing for that action; Stop aborts inference, pending approvals and the active command. Already completed edits remain on disk. Save unsaved editor drafts before asking the agent to change that file or execute a command.

The main process runs the existing bounded ThunderLink agent loop: at most six steps and twelve tool calls per task. Each step permits one correction retry when the gateway rejects generated tool arguments; invalid calls never execute. Task events and the latest task state are saved with the local conversation. After an interrupted application restart, unfinished tasks are identified as interrupted, never silently resumed. Tool progress is displayed without private model reasoning. A connection failure provides a Retry connection button; deployment errors do not require signing in again.

The hosted service must deploy `/api/code/models` and `/api/code/infer`. Set `CODE_MODELS` to a comma-separated allowlist of installed tool-capable models; when omitted, the existing `AGENT_MODELS` allowlist is reused. Locks, roles, account revocation, rate limits and capacity still apply. The server fixes tool definitions by mode and performs inference only; filesystem access and approvals remain in the desktop main process. No Railway or administrator key belongs in the desktop package.

Commands are approved code running with the user's Windows permissions, not a restricted shell or operating-system sandbox. Their output, duration and cancellation are bounded. If Windows rejects process-tree termination, the shell is stopped and a warning reports that descendant termination could not be confirmed. Detached external applications are not guaranteed to be contained. Automatic checkpoints and safe agent-only revert belong to Phase 3; use disposable or backed-up projects during this preview.
