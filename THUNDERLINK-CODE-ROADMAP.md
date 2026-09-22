# ThunderLink Code implementation roadmap

The owner now authorizes a Windows desktop product. This supersedes the earlier browser-only scope for this product, while preserving the web/PWA. No phase is complete solely because its code exists.

| Phase | Acceptance gate | Status |
| --- | --- | --- |
| 1 Foundation | Packaged executable: real files, terminal, Git, auth and session restoration | Foundation verified on development Windows machine; unsigned portable built |
| 2 Coding agent | Ask/Plan/Code/Review, guarded tools, approved command, Stop, real model task | Foundation verified with hosted Thunder and packaged Windows approval flow |
| 3 Review/Git | Agent-only checkpoints/revert preserving prior modifications; controlled Git writes | Initial implementation verified; bounded text checkpoint coverage |
| 4 Intelligence | Bounded retrieval, project memory/instructions and diagnostics | Initial implementation verified; JSON LSP and heuristic symbol index |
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

## Phase 2 evidence — 2026-09-21

Implemented Ask/Plan/Code/Review, fixed tool schemas, local approved edit/patch/rename/delete/create, bounded cancellable PowerShell commands, persistent tool events and one-use approvals. Reuses the shared agent loop through a dedicated account-authenticated hosted inference contract. All 80 tests pass, including ten focused Phase 2 tests covering actual file mutations, approval denial/conflicts, real command timeout/cancellation, approval-time editor changes, bounded model correction, shared-loop orchestration and gateway restrictions. Foundation binary is retained at `release/code/phase1/ThunderLink-Code.exe`.

Live acceptance used a disposable account and an actual temporary Git repository. Thunder read the faulty subtraction function, produced an accurate non-modifying plan, changed it to addition after review, then ran the explicitly approved `node verify.cjs` command, which returned `SUM_VERIFIED`. Task events and exact final file contents were checked. The disposable account was removed. Local evidence: `work/code-live-eIL6sO` under the development workspace (not shipped).

The packaged native Windows UI separately ran a real Thunder task on `work/code-second-project/README.md`: showed the exact before/after approval, accepted Approve once, updated the file on disk and displayed completed task progress. No Windows command was entered or approved through UI automation; the real command workflow was verified through the same backend tool adapter in the acceptance harness. Ask/Plan/Review write exclusion, Stop cancellation and declined/cancelled approval behavior have automated coverage.

The first Lightning planning attempts failed: one generated invalid tool arguments and another claimed validation incorrectly. Those were not counted as successful plans. Added one bounded inference correction attempt for malformed requests without loosening validation, and configured the existing Thunder/Tornado workers for desktop coding. Thunder passed full acceptance; Tornado passed tool-call schema probing only. Small-model quality and CPU cold-start latency remain limitations, not guarantees of general autonomous coding quality.

The unsigned 0.2.0 portable was built and launched on Windows, preserving the real encrypted sign-in and both project sessions. `release/code/ThunderLink-Code.exe`: 110,531,342 bytes, SHA-256 `319f617f5f4e66016d9d4f9812f10bc03de313c3f24b22890ee599b600ac14f8`. Hosted inference commit `39b54dce33dcef3799a42f5a82cca7f2c531dd0c` is live; the initially reported Not found error was caused by the older deployment still serving during Railway's build queue. The updated desktop shows a plain connection message and Retry connection when unavailable. Checkpoints, agent-only revert, parallel tasks, full desktop MCP execution and signed distribution remain later phases.

## Phase 3 development gate — 2026-09-21

85 tests passed. Real Git fixtures verify staging literal filenames, unstaging, committing, history, branches and clean-tree switching. Durable checkpoints preserve pre-task content, including uncommitted user edits, and refuse revert after subsequent changes. Actual packaged Windows UI displayed the real Git diff; the TB emblem now composites cleanly without a black matte. The explicit side-by-side toggle disables Monaco's automatic narrow-panel inline fallback.

Checkpoints cover eligible text files up to 1 MiB each, with bounded command snapshots (2,000 files / 16 MiB), 100 tasks and 64 MiB stored history. Binary/generated/protected files and changes outside the project are not recoverable through this mechanism. Commands still require explicit approval and are not OS-sandboxed. Interrupted checkpoint finalization blocks more writes and requires manual inspection. History UI shows commit metadata and file statistics; remote Git operations remain unavailable. Individual file reverts are conservative, not a whole-repository transactional rollback.

## Phase 4 evidence — 2026-09-21

92 automated tests pass. New tests cover a 355-file repository index, relevant symbol retrieval, framework/test detection, guidance and memory context, credential/ignored-file exclusion, actual JSON LSP errors and corrected diagnostics, and denied external schema requests. The actual RailCode repository indexed 181 eligible files without hitting its limits; a coding/checkpoint query located both implementation modules in 6,020 characters of context. The renderer/Main IPC narrows this further based on prompt size.

The packaged Windows 0.4.0 build displayed the index, saved explicit project memory, opened a file from the index, and showed `diagnostics.json:1:11 · Value expected` from the actual bundled language server. Reloading corrected JSON cleared the Problems count. The clean TB emblem and welcome subtitle were visually checked.

Real hosted acceptance used a disposable account plus an actual Git fixture (`work/code-live-wO1UgF`, outside the shipping tree). Ask explained subtraction, Plan identified the exact change and validation command without modifying files, and Code read current hashes, performed the approved edit and ran `node verify.cjs` successfully. The durable checkpoint then restored the original file. The account was deleted afterward. The first acceptance attempt answered from supplied context without a read tool and included an incorrect numerical example; it was not counted as a pass. The updated acceptance checks evaluate correctness rather than requiring redundant reads when the relevant source is already supplied. Small-model answer quality remains a limitation.

The initial Phase 4 scope is bounded lexical/symbol retrieval and explicit project memory, not a full semantic database. Dependency/framework/script discovery currently uses package.json. JSON is the first actual LSP integration; other languages have syntax highlighting and heuristic indexing but no connected semantic language server. Signed installer, secure updates and clean-machine certification remain Phase 10.

Final review additionally verifies staging files inside new directories and binds diff rendering to the current selection, so stale asynchronous reads cannot replace a newer file selection.

Packaged unsigned Windows x64 portable 0.4.0: `release/code/ThunderLink-Code.exe`, 110,736,418 bytes, SHA-256 `1150b58a8efb69f7067889dc61b038531a76d17fff4fec2e568d7d452d923f33`. The application archive contains the JSON LSP adapter and bundled dependency license notices. The portable launch restored the existing encrypted sign-in and project sessions. Phase 2 executable is retained at `release/code/phase2/ThunderLink-Code.exe`.

## Windows release preview (0.4.1)

The Windows application and installer use desktop/tb-code.svg and its transparent PNG export. Executable resource editing is enabled; the extracted 32px Windows icon has transparent corners. Both NSIS and portable packages build successfully. The actual 0.4.1 application restored the existing encrypted session and project/chat state.

The PWA sidebar announces ThunderLink Code. GET /api/code-release returns current release metadata without caching. GET /api/code-release/download checks the current account on every request; only dev, developer and administrator accounts can download. Assign developer roles through the existing admin account management. No account receives a new role automatically.

PUT /api/admin/code-release requires the server publisher credential, a monotonically increasing semantic version, minimum supported version and SHA-256. Uploads are bounded to 256 MiB and checked before an atomic manifest replacement. Installers live in RELEASE_DIR (default /data/releases on the existing persistent volume); keep one gateway replica for this filesystem publisher. Old version files are retained for operator rollback and need storage management. A Git push alone does not publish a Windows binary: build/test the installer, then run desktop/publish-code.mjs with THUNDERLINK_RELEASE_KEY supplied privately. The PWA download URL immediately resolves the published version; open pages refresh their preview link on focus and each minute.

Desktop update checks run at startup, on focus and every 15 minutes. The footer reports an available or required update according to the release minimumVersion. Clicking opens the fixed ThunderLink AI site for an authenticated developer download. Installation is user-driven; there is no automatic remote executable launch. Existing portable builds predating 0.4.1 require a one-time manual replacement. The assisted NSIS installer detects its registered existing per-user installation and asks before replacement, using the same app ID and preserving AppData. It does not overwrite a portable EXE in an arbitrary folder.

Validation: 94 automated tests passed, including real release streams, corruption/rollback rejection, role authorization and numeric version policy. Both x64 packages built; package metadata is 0.4.1 and the window icon was visually inspected. Full installer upgrade and clean-machine validation remain pending. The development installer is unsigned; signed automatic updates and clean-machine certification are still Phase 10 work.

Production release verification: 0.4.1 is published on ai.thunderlink.online (PWA build 0.0.0032). Installer: 123,208,432 bytes, SHA-256 049e4d337a3e5f5ef95aaa6433652b8e357c7a416c5927ce5e723f9863ec5a67, minimum supported version 0.4.1. A disposable real account was denied as member, allowed after assignment to Developer, downloaded the complete matching binary, and was denied again after role revocation; the test account was removed. The live administrator PWA shows the announcement and download link. The Developer role exists and no existing account was reassigned.

The installed application reports Up to date · 0.4.1. Relaunching setup recognized the existing 0.4.1 installation and displayed the replacement confirmation; the verification reinstall was cancelled. Full cross-version installation/rollback and clean-machine validation remain pending. Development launches from this Codex MSIX context used package-virtualized AppData: the legacy workspace state and LocalCache/Roaming state resolve to the same filesystem ID and contain both verification projects. The normal installed app opens a separate fresh profile; do not claim migration from that isolated development profile. No legacy profile files were removed or copied.
