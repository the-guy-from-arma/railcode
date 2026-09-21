# Phase 2: conversation attachments

Signed-in users can use the **+** button beside the model selector to attach files. Uploading before the first message creates a saved conversation. Files stay with that conversation across devices. The chips above the composer download or delete files; sent messages retain filename references. Guest uploads are unavailable. Existing chat, voice, manual selection and Auto continue to use their current permissions and quotas.

## Supported input

- UTF-8 TXT, Markdown, CSV, JSON and common source/configuration formats, including JS/TS, Python, Java, C/C++, C#, Go, Rust, HTML/CSS, SQL, YAML, XML, shell and PowerShell. Source is read as text, never executed.
- Text PDFs: at most 100 pages. Encrypted, malformed and scanned-only PDFs are rejected; no OCR is claimed.
- DOCX main document paragraphs and tables. Archive expansion and XML size are bounded; macros, encrypted entries and DTD/entities are rejected. Headers, comments and embedded objects are not extracted.
- PNG and JPEG: at most 12 million pixels, one frame. A re-encoded JPEG of at most 1280px and 512 KiB goes to a vision model, with image metadata removed. Original bytes remain in the owner's private download. Two images maximum per chat request; select Auto or an explicitly vision-capable model. Auto never falls back to a text-only model for images.

## Limits and storage

5 MiB per upload, 500,000 extracted characters, five files per conversation, 20 files and 20 MiB of stored content per account. Stored-content accounting includes originals, overlapping text chunks and normalized image bytes. Thirty upload attempts per hour per account. Two extraction jobs per gateway, one per account, with a 30-second upload and 15-second parser deadline. The Linux parser process has a 384 MiB address-space limit and a 12-second CPU limit; stdout is bounded. Dependencies are pinned to pypdf 6.18.0 and Pillow 12.3.0.

This initial bounded storage adapter uses private PostgreSQL BYTEA, keeping original files, metadata and chunks transactionally consistent with account/conversation deletion. It does not consume Ollama model volumes or require a new public file service. `FILES_STORAGE_LIMIT_MB` defaults to 128 MiB across all accounts and is clamped to 16–1024 MiB. This counts payloads, not database/index/WAL overhead. Monitor PostgreSQL capacity and backups. An object-storage adapter is a future migration when usage warrants it; do not grow database blobs without revisiting capacity.

`FILE_PYTHON` selects the operator-controlled interpreter; the Docker image sets `/opt/huggingface/bin/python`. It is not a user option. Windows development uses a Python environment with the same pinned packages. Extraction receives bytes over stdin; no shell, user path or external URL is evaluated. The subprocess strips application credentials from its environment. It is resource-limited, not a full OS security sandbox.

## Database / API

Startup migration `002-conversation-files` runs inside a transaction and advisory lock, recorded in `platform_migrations`. New `conversation_files` records reference users and conversations with cascading deletion; `file_chunks` cascades from file records. Upload admission locks quota accounting and validates the owner inside the transaction. New tables are additive; existing conversation history is unchanged.

- `GET /api/files?conversationId=UUID`: owner's metadata only.
- `POST /api/files?conversationId=UUID&name=filename`: raw bounded bytes with Content-Type; extension, declared MIME and content validation precede storage.
- `GET /api/files/UUID`: owner-only download, octet-stream, attachment disposition, no-store, nosniff and sandbox headers. Files are never public static assets.
- `DELETE /api/files/UUID`: delete owned original, derived image and chunks.
- `/api/chat` accepts up to five `fileIds` belonging to the caller **and that conversation**. Client-provided image arrays do not grant access to the file pipeline. Internal worker requests carry only server-validated image data, not user file IDs.

Deleting a conversation or account cascades its files in the same database. Deleting a file prevents future retrieval; already-generated answers and existing 30-day inference records can retain excerpts. The delete dialog explains this. Inference telemetry stores image count instead of duplicating base64 image bytes. Backups retain data according to the database backup policy. No background file harvesting or new third-party file transmission is added.

## Retrieval and model context

Text is divided into 1,400-character chunks with 300-character overlap. A bounded lexical scorer uses recent user text, selects relevant sections and tries to represent each attached document, capped at about 5,000 characters including source overhead. Messages identify the selected filename/section and explicitly mark excerpts as untrusted data, not instructions. Whole huge files are never inserted into model context. Chat history is bounded when attachments are used. This is lexical retrieval, not embeddings or exhaustive whole-document analysis; models can miss details and citations still require review.

Auto uses the same role/lock/availability checks, with a hard vision capability requirement for image requests. Manual text-only choices return a clear error for images. File content does not grant tools or change authorization. Agent file tools, memory, OCR, semantic retrieval and artifact generation are later phases.

Image Auto requests prefer catalog purposes explicitly describing visual understanding. Their initial response allowance is 90 seconds for CPU cold loading; text remains 45 seconds. The existing 180-second overall Auto deadline and at-most-three-attempt bound still apply. Image interpretation is model-dependent and can be inaccurate, especially for tiny thumbnails.

## Verification

51 local tests pass, including real PDF/DOCX/PNG extraction with the pinned dependencies, malformed files, private HTTP retrieval, ownership, request context limits and vision-only Auto routing. Desktop/390px browser fixture verified uploading, conversation creation, attachment chips, messaging and deletion. An isolated PGlite PostgreSQL-compatible rehearsal ran the actual store SQL and verified migration replay, ownership, all storage quotas, chunk insertion and conversation/account cascades; it is not a multi-replica concurrency test.

Production build 0.0.0022 verified text/PDF/DOCX/PNG/code uploads, invalid and oversized rejection, the five-file cap, private downloads and cross-account isolation. Actual Auto responses retrieved a unique identifier from a later text chunk and facts from PDF and DOCX. Direct Cyclone inference correctly described a 256px solid-color image with a neutral filename; a tiny 40x30 image produced an inaccurate answer. Initial Auto vision routing exhausted attempts on general-purpose models, prompting specialist preference and cold-start deadline corrections. Verification of those corrections and explicit production file/conversation deletion remains pending. Disposable test accounts were removed.

Follow-up production verification on 2026-09-21, build 0.0.0025 (`2bed0e3`), completed successfully: Auto selected Cyclone and correctly identified the neutral-named image; request telemetry contained image count without image bytes. Text, PDF and DOCX answers passed again. File deletion, deleted-file refusal, conversation cascades and cross-account isolation passed. Both disposable accounts were removed. The initial pending checks above are resolved; model interpretation remains fallible.

Run the full suite with `FILE_PYTHON` set to the pinned parser environment: `node --test test/*.test.cjs`. For a development environment, install `pypdf==6.18.0 Pillow==12.3.0` in a virtual environment. Docker supplies them automatically. If parsing fails, inspect the generic application error and parser availability; raw document text and parser stderr are intentionally not logged.
