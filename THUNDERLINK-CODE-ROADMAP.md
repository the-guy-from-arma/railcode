# ThunderLink Code implementation roadmap

The owner now authorizes a Windows desktop product. This supersedes the earlier browser-only scope for this product, while preserving the web/PWA. No phase is complete solely because its code exists.

| Phase | Acceptance gate | Status |
| --- | --- | --- |
| 1 Foundation | Packaged executable: real files, terminal, Git, auth and session restoration | Foundation verified on development Windows machine; unsigned portable built |
| 2 Coding agent | Ask/Plan/Code/Review, guarded tools, approved command, Stop, real model task | In progress |
| 3 Review/Git | Agent-only checkpoints/revert preserving prior modifications; controlled Git writes | Pending |
| 4 Intelligence | Bounded retrieval, project memory/instructions and diagnostics | Pending |
| 5 Tasks | Two isolated real worktree tasks with durable state | Pending |
| 6 Connections | Reuse personal MCP; issue-to-reviewable-local-code without unauthorized remote writes | Pending |
| 7 Multimodal | Provenance, visual reference plus repository implementation, approved preview | Pending |
| 8 Orchestration | Capability-based Auto and local Ollama routing/fallback | Pending |
| 9 Application testing | Explicitly enabled/approved observation and interaction loop; operator license decision | Pending |
| 10 Distribution | Installer/portable, signed secure updates, clean-machine full workflow | Pending; certificate and clean-machine validation need external release infrastructure |

## Development loop

Inspect → minimal coherent implementation → existing and new tests → fix → build → real workflow verification → record evidence/limitations → advance. The web baseline has 65 automated tests. Use FILE_PYTHON pointing at the prepared file-parser virtual environment when running extraction tests on this Windows development machine. Keep desktop dependencies/build separate from Railway's package-lock and image. Do not push unrelated web deployments just to package a local desktop build.

## Known limits at baseline

The old renderer does not implement desktop IPC. Public inference strips tool calls; Phase 2 needs an account-authenticated scoped inference contract, not an administrator secret. Terminal commands execute with user privileges. UserData persistence is local and not a replacement for PostgreSQL web history. Code signing and clean-machine validation cannot be claimed from a developer-machine build. AGPL operator distribution is deferred until its integration/licensing decision.

## Phase 1 evidence — 2026-09-21

70 automated tests passed, including actual Git/file lifecycle, path/junction/hardlink protections, atomic draft recovery and renderer asset isolation. The separate real Windows ConPTY check passed cwd/stdout/stderr/resize/Ctrl+C/restart and confirmed owned PowerShell PIDs exited. node-pty 1.1.0 prints an upstream AttachConsole diagnostic during shutdown on this machine; the process-exit checks passed. A trial of its alternative ConPTY DLL hung and was reverted, not treated as a pass.

The packaged Electron application was launched normally on Windows with sandbox and context isolation enabled. Verified native Add folder/Create project, both projects in the sidebar, Monaco editing/dirty state/Save, exact saved contents on disk, actual Git branch/modified status and diff. Closed/reopened and verified the unsaved draft, tab, project, conversation and window restoration. The owner signed in manually; a real hosted chat completed, and the Windows-encrypted account session and chat survived another restart. Separately verified live desktop account login/logout revocation using a disposable account and removed that account afterward.

Foundation portable: `release/code/ThunderLink-Code.exe`, 110,523,323 bytes, SHA-256 `e75c0c3626b51a95866534c34b2f53bb5f9c707c0afa6a1c50deeb745afc753f`. This is a developer-machine foundation build, not Phase 10 certification. See `desktop/code/README.md` for repeatable build commands and current limits. The user-visible account sign-out dialog itself was not automated; the backing logout contract was verified.

## Phase 2 — implementation in progress

Added Ask/Plan/Code/Review, fixed tool schemas, local approved edit/patch/rename/delete/create, bounded cancellable PowerShell commands, persistent tool events and one-use approvals. Reuses the shared agent loop through a dedicated account-authenticated hosted inference contract. Eight focused Phase 2 tests pass, including actual file mutations, approval denial/conflicts, real command timeout/cancellation, shared-loop orchestration, and gateway restrictions. Live hosted agent acceptance and the updated Windows package are still pending; do not mark Phase 2 complete from unit tests alone. Foundation binary is retained at `release/code/phase1/ThunderLink-Code.exe`.
