# Agent expansion status

## Implemented locally

- Developer-only Chat / Agent / Plan selector beside the existing model selector. Copies the draft and associates a task with the current saved conversation.
- Server retrieves recent conversation messages using the authenticated owner; client-supplied configuration cannot insert privileged messages. Maximum 12 messages / 6,000 content characters.
- Context retention removes complete older tool exchanges only when necessary. Identity, request, preferences, conversation context and the latest tool exchange remain intact. Oversized protected context still fails explicitly. This is retention, not semantic summarization.
- Shared desktop preparation and Railway Docker packaging include the context module.
- PWA plans run without connected tools. Execution requires approval of the exact saved plan, current model/connection permissions and separate tool approvals. Duplicate execution requests return the same task.
- Completed tasks can return to a linked chat or create one. Database transactions preserve existing messages and prevent duplicate result delivery.
- Desktop completed plans expose an approval action. Code execution receives the saved plan, while filesystem and command approvals remain enforced.
- Database worker leases with 20-second heartbeats, 90-second expiry and stale-worker fencing. Interrupted external actions are not replayed; users can request a tool-free recovery plan.
- Bounded Research tasks use Railway knowledge federation and selected MCP connections. Reports retain source excerpts, URLs, snapshot dates and partial-library warnings.
- Manual comparison sends the same prompt, history and reference snapshot to two permitted models, recording independent answers, failures and duration. No automatic winner.
- Shared PWA/desktop Documents & skills library: owner-scoped Markdown editing, exports, concurrency checks and the latest 30 versions. Restoring creates a draft for review.
- Public GitHub Markdown skill previews pinned to a commit, with bounded content and retained license provenance. Only explicitly selected text instructions apply; scripts and packages never execute.
- Search within the user's saved web conversations.
- Read-only scoped developer keys for tasks, library and reference search. Keys expire after 30 days, are stored hashed, displayed once and can be revoked. They cannot approve or execute actions.
- Desktop cloud-task controls use narrow IPC and existing encrypted authentication. Local project files are not automatically attached. Saved skills can be applied to local coding tasks.

## Validation

- 133 repository tests passed, including plan tamper rejection, connection revocation, tool-free web planning, comparison failures, scoped API access and desktop plan-to-file execution with approval.
- PostgreSQL-engine integration checks passed for repeatable migrations, ownership, duplicate execution, result delivery, revision increments and deleted conversations.
- Additional PostgreSQL-engine checks passed for lease expiry/fencing, document versions/concurrent edits and API key hashing/revocation. A browser test against the actual library API and PostgreSQL engine verified editing, history restoration, skill selection and account reset.
- Chromium exercised the actual PWA assets with explicitly synthetic service responses: plan without connections, selecting a connection before execution, returning the result to chat and hiding mode selection for ordinary accounts. No browser JavaScript errors. This does not verify production inference or deployment.
- Windows NSIS installer and portable EXE built successfully using the cached Electron 44.4.3 runtime. Archive inspection verified the plan module, preload action and approval controls and confirmed the Odysseus checkout is excluded. These are local development artifacts with the existing 0.4.1 version, not a published update.
- Packaged Electron automation failed in Playwright's protocol handler with an assertion before application checks, both with and without headless mode. Desktop end-to-end validation remains open; successful packaging is not evidence that every packaged workflow works.
- Updated NSIS and portable 0.4.2 builds succeeded in `release/code-0.4.2`. Raw protocol diagnostics exposed renderer/GPU startup failures with Windows status 0xC0000135 and ERR_FAILED in this execution environment. Protections remain enabled; a normal desktop launch is required before publishing this version.

## Remaining

- Production deployment and real-account end-to-end validation; packaged desktop workflow validation.
- Model-aware token budgets and durable semantic summaries for longer tasks.
- Semantic retrieval, conversation folders and automatic memory suggestions are not part of this increment; current search is bounded lexical search.
- Executable workflow bundles, outbound API write scopes and a ThunderLink MCP server need further implementation. Instruction skills and external keys are deliberately bounded.
- Research requires configured reference services or selected MCP connections; no web-search provider or embedding infrastructure is silently installed.
- Calendar/email automation, image-generation services and training changes are not included. The removed benchmark schedule remains removed.

## Sources and credits

The changes above are independently implemented; no Odysseus source was copied into them. No new user-facing credits or source panel has been added. Preserve existing notices. Any subsequent source reuse must record its pinned origin, modifications, license and required notices in THIRD-PARTY-NOTICES.md. An AGPL-derived deployment needs its applicable corresponding-source offer before release; the dedicated credits location remains to be specified.

These changes have not been deployed. Do not describe the complete expansion as released. The separate Odysseus review copy is retained temporarily at the user's request and is outside the application packaging directory; remove it when the expansion is finished.
