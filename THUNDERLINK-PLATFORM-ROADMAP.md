# ThunderLink platform assessment and incremental roadmap

Assessment date: 2026-09-21. Baseline: `d0353f1` (production build 0.0.0019).

## Repository boundary

ThunderLink AI is the deployed product of `the-guy-from-arma/railcode`, not a second AI codebase. The owner confirmed using RailCode as the shared repository. Repository inventory, first-party server/UI/desktop/speech implementations, schema initializers, tests, deployment files, and all Markdown documentation were inspected; the vendored operator was reviewed at its documented CLI and adapter boundary. This is an architecture assessment, not a complete audit of third-party dependencies. Storefront, CAD and ThunderLink Cloud repositories are separate products and are not being rewritten or merged.

## Existing architecture

The web/PWA is vanilla JavaScript and CSS. `server.mjs` is both public gateway and authenticated model-worker gateway. Main connects to PostgreSQL and routes prefixed model IDs to dedicated Ollama/GGUF services; cross-project calls use authenticated HTTPS. Main and model workers share one Dockerfile and Git deployment source. Speech uses a separate Python container image. Configuration lives in Railway variables, not browser assets.

RailCode's retained Electron code is a separate client inside this same repository. Its IPC, project filesystem adapter and desktop operator are foundations for future ThunderLink Work, not current browser capabilities. The public desktop download returns 404. The current browser renderer no longer uses Electron IPC; ordinary chat discards client tool definitions. Therefore the README's working-desktop description is outdated: reinstating desktop requires integration work and testing, not merely renaming or distributing an executable.

```mermaid
flowchart TD
  Web[ThunderLink Web / PWA] --> API[Account-aware API gateway]
  API --> DB[(PostgreSQL)]
  API --> Route[Model routing]
  Route --> Workers[Ollama / GGUF workers]
  API --> Agent[Bounded persistent agent runtime]
  Agent --> MCP[Approved read-only MCP services]
  API --> Voice[Voice gateway]
  Voice --> Speech[VAD / STT / TTS workers]
  Future[Future ThunderLink Work] -. scoped local adapters .-> API
```

## Feature inventory and reusable modules

| Area | Actual implementation | Gaps / reuse decision |
| --- | --- | --- |
| Accounts | `accounts.mjs`, `admin-store.mjs`: scrypt passwords, hashed opaque sessions, Secure HttpOnly cookies, ownership, session revocation, reset links | Reuse. Email delivery/verification absent; migrations currently startup DDL. |
| Conversations | User-owned JSONB history, optimistic revisions, independent in-flight conversations | Reuse. History save is browser-driven; robust server-side turn persistence is future work. |
| Profiles | `profile.mjs`, `user_profiles`, settings UI; bounded preferences injected below system instructions | Reuse. Not durable selective memory. |
| Models | `models.mjs`, `MODEL_BACKENDS`, `PUBLIC_MODELS`, GGUF importer, roles and locks | Reuse configuration. No Auto, capability registry or health-aware fallback at baseline. |
| Streaming | `inference.mjs`, `ui/stream.js`, `chat-runs.mjs`, `usage-meter.mjs` | Reuse cancellation and accounting. Browser reader supports Safari. Existing manual proxy passes worker status/errors through. |
| Agents | `agent-runtime/service/store.mjs`, PostgreSQL queue/events, six steps, twelve calls, five-minute bound | Reuse. One task per user, one worker per main process. No approval/resume or checkpoint recovery. Queue threshold is not an atomic global quota. |
| MCP | Official SDK, fixed operator-reviewed HTTPS endpoints, redirect refusal, allowlists, Ajv, deadlines, text truncation | Reuse. Public connections require opt-in and no operator token. No custom user endpoints/OAuth. Result truncation happens after SDK receipt; wire-size hardening remains. |
| Voice | `voice-gateway.mjs`, `speech/app.py`, VAD, Whisper, Kokoro, experimental VibeVoice | Reuse. Dictation and minimal live voice work; session creates saved conversation first. Current UI fixes Kokoro voice and pauses input while responding: true barge-in and voice selector are missing. |
| Desktop | `desktop/tools.cjs`: project realpath boundary, protected metadata, reviewed file edits/commands | Preserve. Shell is not OS-sandboxed; revalidate paths after approval to address filesystem races before release. |
| Computer use | `desktop/operator.cjs` plus AGPL vendored CLI: explicit enable, observed targets, reviewed action, subsequent observation | Preserve disabled. No new desktop installation or automatic activation. Separate security review and live Windows tests required. |
| Admin | Account management, locks, role permissions, audit, prompt/conversation review, app request metrics | Reuse. Railway stats optional and deferred. Sensitive reviews audited; detailed requests retained 30 days. |
| Usage | PostgreSQL fair-use windows, measured token totals, illustrative coffee comparison | Reuse. Keep free to users; no mandatory paid APIs. |
| PWA | TB icons, mobile drawer, safe-area layout, offline public notice | Reuse. API/account content is not cached by service worker. |
| Files, memory, research | No attachment store, chunks, memory table, source provenance or research workflow | Add incrementally after Auto. Do not describe a model labeled “Research” as live research. |
| Schedules / artifacts | No scheduler, artifact store, resumable approval framework or developer API | Future phases only. |

## Database architecture and planned changes

Existing tables: `users`, `sessions`, `conversations`, `guest_trials`, `rate_limits`, `password_resets`, `admin_audit`, `model_locks`, `access_roles`, `model_access`, `inference_requests`, `usage_totals`, `ops_metadata`, `app_builds`, `agent_tasks`, `user_profiles`. User-owned records generally cascade on account deletion; admin audit intentionally retains identifiers. Queries use parameters. Conversation updates compare revisions. App build increments use a transaction/advisory lock.

Phase 1 adds only nullable/defaulted routing metadata to inference requests; real selected model stays in existing `model`. No conversation schema change: its model can remain Auto while response activity records the selected public label. Use additive idempotent DDL. Verify against PostgreSQL, not solely a SQL mock. Never delete production data to migrate.

Later: user-owned `files`/`file_chunks` (private object storage references, bounded extraction), `memories` plus opt-out preferences, task source/artifact/approval records, then a separate scheduler. Add migrations with explicit versioning before further schema growth. No embedding table until a concrete retrieval provider is selected. Reuse current account IDs and ownership checks throughout.

## Shared architecture / refactoring

Keep one account service, agent runtime, tool layer, speech gateway and catalog. Extract small provider adapters around inference and discovery rather than restructuring every route. The capability registry should take operator metadata, not model brand names. Future providers implement inventory and normalized inference event interfaces. Persistent tasks should eventually have a dedicated worker and shared cancellation before scaling beyond one main replica.

Avoid moving the vendored operator into web execution or sharing server credentials with desktop. A future local executor authenticates as its user and has explicit project grants and application-enforced READ/MODIFY/EXECUTE/EXTERNAL WRITE/DESTRUCTIVE approvals. Pending approvals bind actor, exact arguments, scope, expiry and one-time consumption. Never replay an uncertain external write after a crash.

## First production change: ThunderLink Auto

Add a virtual Auto option alongside manual models, initially for signed-in text and transcribed voice chat. Guests keep the existing basic-model/five-message policy. Existing agent model allowlists remain separate until Phase 4. Auto classifies requirements deterministically (no extra model call), ranks permitted installed candidates by capabilities and cost/speed, and retries compatible alternatives only before a response has begun. Limit candidates and deadlines. Locks, current sessions and role policies are checked before every attempt. Preserve Stop, conversation ownership, capacity and daily allowances.

Use explicit optional catalog metadata (`capabilities`, `speed`, `priority`, `contextLimit`, `outputLimit`, `auto`) with compatibility inference from existing purpose descriptions. No weather-name routing rules. Inference-ready discovery is bounded and briefly cached; installed does not guarantee successful inference, so early failure fallback remains necessary. Never claim vision/research/tools were executed merely because a category matched. Attachment intake and live search remain later phases.

Show actual public model choice/fallback in response activity and retain it in PostgreSQL request telemetry. Do not expose endpoints, credentials, private reasoning or raw worker errors. Fail clearly if no permitted compatible candidate remains. Never splice two models into one already-started answer or replay tool execution.

## Security and privacy

Preserve sessions, roles, ownership, opt-ins, origin checks, bounded arguments and private deployment credentials. Auto is not a privilege grant. A guessed model ID or prompt cannot override a lock, route to a user URL or add tools. Separate untrusted content/preferences from platform context. Maintain upstream model and AGPL notices; the platform provides orchestration and integrations, not a blanket claim of training upstream models.

Auto telemetry records category, chosen model, attempt and timing, not additional copies of file/audio content. Existing request retention applies. Later uploads need byte limits, magic/type validation, decompression limits, parser timeouts, quotas, owner-only retrieval/deletion and extraction without macros/execution. Memories must be visible, editable, relevant, bounded, and disableable. Audio remains transient.

## Testing and deployment strategy

Baseline suite: 37 tests; one full parallel run exposed the gateway test's two-second startup deadline under machine load. Increase readiness allowance without relaxing assertions, then rerun. Current tests cover password hashing, permissions, session management behavior, roles, locks, guest quota, MCP discovery/schema/allowlists, agent bounds, cancellation, streaming, desktop path/approval boundaries and voice authorization. They do not replace live PostgreSQL, device, worker or browser checks.

Auto tests must cover categories, rename-independent metadata, locked/restricted/uninstalled exclusions, unrelated worker failure, bounded discovery, retry limits, pre-response failures, no retry after output, cancellation, quota, ownership, selected-model accounting, no secret exposure and manual selection regression. Validate migrations on disposable PostgreSQL state and existing production startup. Use disposable accounts for production smoke checks; remove only created test data. Browser-check Auto selection and activity, including phone width, with actual rendered controls. Record unresolved limits honestly.

Deploy logically separated commits, verify main health and revision, then model responses. Root image changes otherwise rebuild every model worker; avoid needless fleet restarts for gateway-only changes. Keep rollback to the previous main commit available; additive columns are backward-compatible. Do not enable later capabilities until their independent tests pass.

## Ordered implementation plan

1. Assessment and Auto: registry, classifier, health/fallback, UI, telemetry, tests, deployment checks.
2. Files: private ownership storage, validation, extraction and bounded lexical retrieval; images only with validated vision path. Semantic retrieval later.
3. Memory: user-managed durable facts, relevance selection, edit/delete/disable; no silent transcript harvesting.
4. Agent Mode: integrate existing persisted tasks with chat shell; validated capability selection; do not weaken execution bounds.
5. Connections: expand reviewed read-only adapters; separately design per-user OAuth, token encryption and revocation.
6. Research: actual retrieval workflow, persisted sources, citations tied to retrieved records, clear unavailable-tool errors.
7. Voice: reuse speech pipeline; voice preferences and barge-in with cancellation/device validation.
8. Work/Desktop: recover renderer/IPC integration, shared API, project-scoped grants; explicit local installation only.
9. Code: shared task runtime, repository read/diff/test tools and scoped approvals; isolated execution where possible.
10. Computer use: preserve opt-in/observation/review; stronger privilege and external-write controls.
11. Durable tasks: separate worker, atomic admission, checkpoints, approvals, source/artifact retention; no unsafe replay.
12. Scheduling: safe read-only jobs first, pause/resume/cancel, independent scheduler, idempotency and limits.
13. Plugin/developer foundations: future API auth, integrations and webhooks only after core controls mature.

This document distinguishes the assessed baseline from the implementation log below. Later phases are plans, not shipped capabilities.

## Implementation log

- Assessment complete. Phase 1 code implemented with 45 passing tests, including eight Auto tests. Browser fixture verified default Auto, actual-model activity, manual selection and 390px phone layout.
- Production verified on 2026-09-21: implementation commit `0ccd89db5c874b589824e477c2852969f28872f5`, build `0.0.0020`. Auto selected Lightning and completed a real response; actual model, routing metadata and response persisted in PostgreSQL. Manual inference, saved-history round trip, cross-account isolation and one fair-use charge per accepted chat passed. Both disposable verification accounts were removed.
- Isolated PostgreSQL verification could not obtain a connection because existing Railway CLI credentials were rejected. No schema was created by that attempt. Production startup and persisted Auto request verified the additive migration; an isolated recovery rehearsal remains unverified. Railway displayed a past-due billing notice, but the deployment completed. No payment actions were taken.
- Phase 2 implemented: private conversation attachments, bounded document extraction and lexical retrieval, image normalization and vision routing, explicit upload/storage limits and owner-only deletion/download. Storage uses a bounded PostgreSQL blob adapter rather than a separate object store in this first release, preserving transactional cascades and avoiding new public infrastructure. See `THUNDERLINK-FILES.md` for schema, API, limits and verification. 51 local tests and desktop/mobile browser fixtures pass; live deployment verification pending.
- Phase 3 implemented: explicit opt-in saved facts, Settings → Memory, create/edit/delete/clear controls, revision-aware updates, private PostgreSQL storage and bounded lexical selection in signed-in Auto/manual chat (including transcribed voice). No automatic transcript harvesting or agent-memory integration. 55 tests and an isolated database rehearsal pass; desktop/mobile controls verified. Production checks pending deployment. See `THUNDERLINK-MEMORY.md`.
- Phase 2 follow-up verified on build 0.0.0025 (`2bed0e3`): real text/PDF/DOCX responses, Auto Cyclone image response, image telemetry minimization, ownership and file/conversation deletion passed. Disposable accounts removed.
- Phase 4 implemented: Agent Mode in the main shell, saved task navigation, explicit connection/model selection, observed progress, cancellation and owner-scoped task detail. Existing bounded runtime and MCP permissions are reused. Atomic queue admission replaces the racy threshold. 57 tests, database rehearsal, desktop/mobile UI checks and a real production MCP task passed; deployment verification remains pending. See `THUNDERLINK-AGENT-MODE.md`. Phase 5 and later have not begun.
- Phase 3 production verified on build 0.0.0026 (`a41b6c4`): opt-in recall in Auto, replacement in manual chat, exclusion of unrelated/disabled/deleted memories from recorded prompts, owner isolation, optimistic revisions and clear-all passed. Production migration and persistence passed. Disposable accounts removed. This resolves the Phase 3 deployment checks above.
