# ThunderLink Auto

Select **ThunderLink Auto** in the chat model menu. It is the initial choice for signed-in users; saved conversations retain their manual selection. Response activity shows the actual selected model and any fallback. Guests retain Tremor and the five-message trial. Voice transcripts use the same chat selection. Agent tasks still use `AGENT_MODELS`; Auto does not grant tools.

## Registry and routing

`PUBLIC_MODELS` remains the source of curated models. Existing entries work unchanged. Optional operator-controlled fields:

```json
{"name":"worker::installed-model","label":"Public name (Purpose)","capabilities":["coding","reasoning"],"speed":"balanced","priority":0,"contextLimit":4096,"outputLimit":1024,"auto":true,"tools":false,"vision":false}
```

Capabilities: everyday, conversation, writing, coding, research, planning, reasoning, math, multilingual, structured, vision. Speed: fast, balanced, deep. Priority is bounded -10..10. Context limit is clamped 1024..8192; output limit 64..2048. These settings do not increase separately configured worker limits. With old catalog entries, purposes inside parentheses supply compatibility metadata; names and upstream IDs do not determine capabilities. Purpose labels are intended use cases, not benchmark scores. Use `auto:false` for a model that should stay manual-only.

The classifier is deterministic, bounded to recent user text, and makes no paid/external routing call. It is a heuristic, not a perfect semantic classifier; manual selection is always available. Short follow-up questions consider the preceding user message. Rank exact capability matches first, with speed preference for everyday chat. General permitted alternatives can answer text tasks if specialists fail. Vision is a hard capability requirement in the registry, and Phase 2 enables PNG/JPEG through the owner-checked attachment pipeline. Direct client image payloads remain rejected. See `THUNDERLINK-FILES.md`. Research classification is text assistance, not web retrieval, and the model is explicitly told no live search exists in chat.

## Provider boundary and limits

`model-inventory.mjs` probes only configured providers, at most six concurrently, each with a four-second deadline. Results share a ten-second cache. One failed worker or local Ollama failure does not remove other healthy workers. Discovery checks installed weights, not guaranteed inference readiness.

`auto-router.mjs` handles classification, registry normalization and ranking. `provider-stream.mjs` normalizes Ollama-compatible JSON events and bounded pre-response fallback. `auto-chat.mjs` owns account/role/lock/quota checks, bounded history, conversation scope, routing telemetry and response transport. No provider URLs or credentials come from user inputs.

- Three candidates maximum; 45 seconds to first content/reasoning per attempt; three-minute overall request deadline.
- Recheck live session, locks and role access before every inference attempt. Existing gateway capacity, per-conversation ownership and Stop apply.
- One fair-use allowance consumed per accepted Auto request; each attempted inference is separately recorded, with real measured token counts when supplied.
- Retry errors, empty responses and busy/unavailable providers only before any content or reasoning starts. Never splice a second model into a partial answer. Cancellation never starts a fallback.
- Never retry a tool action. Chat tools are not exposed. Raw worker errors, private thinking and tool calls are not forwarded.
- Bound event size to 256 KiB and answer text to 200,000 characters. History keeps recent whole messages within a character budget derived from context metadata (a conservative heuristic, not a tokenizer). Reject an oversized latest message; tell the model when older turns were omitted.

## Persistence and operations

Additive migration: nullable `inference_requests.routing JSONB`. Values contain `mode`, `category`, `attempt`, `fallback`. Existing `model` is the actual routed ID, so existing model usage analytics continue working. The admin request detail shows category and attempt. Application routing logs contain only request ID, public label, category and attempt. Existing 30-day request retention applies.

Conversation `model` remains `thunderlink-auto` so future turns can route independently. Browser-saved activity records the selected public label and fallback event. Existing optimistic history sync is reused; server request accounting remains independent of browser saves. Deploy only the gateway for this change; unchanged workers can accept the existing authenticated chat protocol. Rollback code tolerates the additional nullable database column.

## Verification status

Verified on 2026-09-21: implementation commit `0ccd89db5c874b589824e477c2852969f28872f5`, live build `0.0.0020`. All 45 local unit/integration tests passed. Browser fixtures verified default Auto, selected-model activity, manual switching and a 390px phone layout.

Production smoke checks used two disposable accounts. The catalog exposed Auto and 25 installed manual models. Auto selected Lightning and returned a complete greeting. Admin request inspection confirmed the actual model, complete response and `routing.mode=auto` persisted in PostgreSQL, verifying the additive migration on production startup. Saved history round-tripped; another account could neither read the conversation nor submit an Auto request against it. A manual reply also completed. The two accepted chats consumed exactly two fair-use requests. Both test accounts were removed after verification.

The isolated PostgreSQL rehearsal could not obtain credentials because Railway CLI authorization was rejected before any database changes. Production verification above covers the migration and request persistence, not a full database recovery exercise or every model's performance. Railway also displayed a past-due billing notice; deployment completed despite that notice. No payment actions were taken.
