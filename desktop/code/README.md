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

`code:pack` produces the unpacked Windows application. `code:dist` produces the portable `release/code/ThunderLink-Code.exe` and assisted `release/code/ThunderLink-Code-Setup-<version>.exe`. Close the application before repackaging. Both are unsigned development previews, not signed 1.0 releases.

The app uses the existing ThunderLink account service. Sign in through the bottom-left account menu. Tokens remain in the main process and are encrypted by Electron safeStorage. Projects, drafts, local coding conversations, window state and settings live under `%APPDATA%/ThunderLink Code`; moving/updating the portable executable preserves them.

Choose project → New project → Add opens a native directory picker. A project uses one source root. Files, Changes and Terminal open the workspace beside the conversation. Changes opens the local Git and task review panel. File APIs exclude credential files, Git metadata, links/junctions and paths outside the root. External edits cause a save conflict instead of silent overwrite. Terminal commands run with the Windows user's permissions; the project directory is their starting location, not an operating-system sandbox.

For automated backend fixture tests, `THUNDERLINK_CODE_DATA` may point at a disposable absolute data directory. Never point verification at a user's real source tree. The terminal acceptance check creates and removes its own temporary directory and verifies actual PowerShell processes exit.

Known foundation limits: Windows x64 only; text files up to 1 MiB, 30 tabs and 100 local conversations per project; bounded literal search; only empty directories can be deleted; no cloud sync of local project drafts. Filesystem checks do not defend against a hostile external process racing directory replacements at the OS level. Signing, automatic verified installation and clean-machine certification remain Phase 10 work.

## Coding preview (Phase 2)

Choose Ask, Plan, Code or Review beside the composer. Ask, Plan and Review expose only project read/search/Git tools. Code additionally exposes file changes and PowerShell commands. Each change or command presents a one-use approval showing its path and before/after contents or exact command. Decline executes nothing for that action; Stop aborts inference, pending approvals and the active command. Already completed edits remain on disk. Save unsaved editor drafts before asking the agent to change that file or execute a command.

The main process runs the existing bounded ThunderLink agent loop: at most six steps and twelve tool calls per task. Each step permits one correction retry when the gateway rejects generated tool arguments; invalid calls never execute. Task events and the latest task state are saved with the local conversation. After an interrupted application restart, unfinished tasks are identified as interrupted, never silently resumed. Tool progress is displayed without private model reasoning. A connection failure provides a Retry connection button; deployment errors do not require signing in again.

The hosted service must deploy `/api/code/models` and `/api/code/infer`. Set `CODE_MODELS` to a comma-separated allowlist of installed tool-capable models; when omitted, the existing `AGENT_MODELS` allowlist is reused. Locks, roles, account revocation, rate limits and capacity still apply. The server fixes tool definitions by mode and performs inference only; filesystem access and approvals remain in the desktop main process. No Railway or administrator key belongs in the desktop package.

Commands are approved code running with the user's Windows permissions, not a restricted shell or operating-system sandbox. Their output, duration and cancellation are bounded. If Windows rejects process-tree termination, the shell is stopped and a warning reports that descendant termination could not be confirmed. Detached external applications are not guaranteed to be contained. Phase 3 checkpoints cover eligible text changes; see their limits below.

## Review and Git (Phase 3)

Changes offers working-tree, staged, agent-task and history views. Choose inline or side-by-side Monaco diffs. Agent edits have durable before/after checkpoints; Revert restores the pre-task contents, including earlier user modifications, and refuses if the file has changed again. Stage/unstage, commit, create branch and clean-tree branch switching require native confirmation. Git fingerprints and file hashes are rechecked after confirmation. Hooks, external diffs/textconv and staging filters are not executed. No remote Git operation is exposed. History shows commit metadata and changed-file statistics.

Command checkpoints cover at most 2,000 eligible UTF-8 text files / 16 MiB, excluding dependencies, generated directories, protected paths, binaries and files larger than 1 MiB. They cannot restore changes outside the project, Git metadata, permissions or ignored binary/generated artifacts. A concurrent external editor can modify files while a command runs; command checkpoints reflect observed before/after contents, not exclusive attribution. Incomplete checkpoint finalization blocks further writes in that task and requires manual review. History is limited to 100 tasks / 64 MiB per project; automatic pruning and archival UI are not implemented. Back up the userData checkpoint file before manual archival.

## Project intelligence (Phase 4)

Project intelligence opens a searchable local file/symbol index and editable project memory. Rebuild index refreshes external changes immediately; otherwise indexes cache for up to 60 seconds. Git-ignored files are omitted in repositories. The scan is bounded to 5,000 paths, 20 MiB of eligible content and 15 seconds; individual symbol scans use the first 64 KiB. Symbol discovery is heuristic, not semantic cross-reference resolution. Dependency/framework/build-script discovery currently uses package.json.

Starting a task adds a bounded relevant selection of file metadata, snippets, explicit memory and root/nested AGENTS.md / THUNDERLINK.md / README guidance. Content is checked again before transmission, remains untrusted, and cannot grant tool permissions. The whole repository is never sent by default. Memory is local to this project and update-safe in the existing state file.

Problems displays actual JSON language-server diagnostics for open .json files up to 256 KiB, with editor markers and click-to-line navigation. The bundled Microsoft MIT server runs as a local child process using LSP over stdio. It has no HTTP/filesystem schema providers; server-initiated requests are rejected. No repository-installed language server is launched. TypeScript/Python/Rust and other semantic language servers are future integrations.

## Windows release preview (0.4.1)

The Windows application and installer use desktop/tb-code.svg and its transparent PNG export. Executable resource editing is enabled; the extracted 32px Windows icon has transparent corners. Both NSIS and portable packages build successfully. The actual 0.4.1 application restored the existing encrypted session and project/chat state.

The PWA sidebar announces ThunderLink Code. GET /api/code-release returns current release metadata without caching. GET /api/code-release/download checks the current account on every request; only dev, developer and administrator accounts can download. Assign developer roles through the existing admin account management. No account receives a new role automatically.

PUT /api/admin/code-release requires the server publisher credential, a monotonically increasing semantic version, minimum supported version and SHA-256. Uploads are bounded to 256 MiB and checked before an atomic manifest replacement. Installers live in RELEASE_DIR (default /data/releases on the existing persistent volume); keep one gateway replica for this filesystem publisher. Old version files are retained for operator rollback and need storage management. A Git push alone does not publish a Windows binary: build/test the installer, then run desktop/publish-code.mjs with THUNDERLINK_RELEASE_KEY supplied privately. The PWA download URL immediately resolves the published version; open pages refresh their preview link on focus and each minute.

Desktop update checks run at startup, on focus and every 15 minutes. The footer reports an available or required update according to the release minimumVersion. Clicking opens the fixed ThunderLink AI site for an authenticated developer download. Installation is user-driven; there is no automatic remote executable launch. Existing portable builds predating 0.4.1 require a one-time manual replacement. The publisher defaults minimumVersion to the new version, so older supported clients show Update required; THUNDERLINK_MINIMUM_VERSION can retain support for an older release. The assisted NSIS installer detects its registered existing per-user installation and asks before replacement, using the same app ID and preserving AppData. It does not overwrite a portable EXE in an arbitrary folder.

Validation: 94 automated tests passed, including real release streams, corruption/rollback rejection, role authorization and numeric version policy. Both x64 packages built; package metadata is 0.4.1 and the window icon was visually inspected. Full installer upgrade and clean-machine validation remain pending. The development installer is unsigned; signed automatic updates and clean-machine certification are still Phase 10 work.

Production release verification: 0.4.1 is published on ai.thunderlink.online (PWA build 0.0.0032). Installer: 123,208,432 bytes, SHA-256 049e4d337a3e5f5ef95aaa6433652b8e357c7a416c5927ce5e723f9863ec5a67, minimum supported version 0.4.1. A disposable real account was denied as member, allowed after assignment to Developer, downloaded the complete matching binary, and was denied again after role revocation; the test account was removed. The live administrator PWA shows the announcement and download link. The Developer role exists and no existing account was reassigned.

The installed application reports Up to date · 0.4.1. Relaunching setup recognized the existing 0.4.1 installation and displayed the replacement confirmation; the verification reinstall was cancelled. Full cross-version installation/rollback and clean-machine validation remain pending. Development launches from this Codex MSIX context used package-virtualized AppData: the legacy workspace state and LocalCache/Roaming state resolve to the same filesystem ID and contain both verification projects. The normal installed app opens a separate fresh profile; do not claim migration from that isolated development profile. No legacy profile files were removed or copied.
