# ThunderLink subject training preparation

This is a Railway-only, authenticated data preparation service. It does not
silently retrain or replace any deployed model. `/status` reports this explicitly.

## Initial subject tracks

| Track | Data | Objective | Important boundary |
|---|---|---|---|
| Conversation | SmolTalk constraints and rewriting | Follow requested format, rewrite clearly | Only the two Apache-2.0 components; not the entire mixed-license collection |
| Coding | BigCode self-OSS instruction 50k | Python instruction/solution pairs | Do not execute dataset code; use separate sandboxed functional evaluation |
| Grounding | SQuAD v2 | Answer from a passage or abstain | Wikipedia passages are training examples, not current facts |
| US law | BillSum | Summarize supplied legislative text | Bills are not necessarily enacted/current law; California holdout remains separate in raw provenance |
| UK law | Pending source-level review | Summarization, jurisdiction, authority and date | Do not mix US/EU/UK holdings or claim US training covers UK law |

`catalog.json` records reviewed source files, immutable revisions, download sizes,
SHA-256 hashes and licensing. About 280 MB compressed for this first batch;
a single 50 GB Railway volume has ample preparation headroom. More containers
are unnecessary until measured usage/parallel jobs justify them.

## API and persistence

- `GET /health`: public health only.
- `GET /catalog`, `GET /status`: bearer `TRAINING_KEY` required.
- `POST /prepare {"id":"grounded-answers"}`: approved catalog IDs only.
- One job at a time. Interrupted jobs are marked interrupted after restart.
- Checksummed raw files are reusable on retry. Completed generations are immutable.
- Only `READY.json` identifies a completed preparation; partial generations never
  become training input. Retention cleanup is manual; budget checks include them.
- No arbitrary URL, shell, dataset script, model training or model promotion API.
- No credentials or dataset content in public responses.

The preparation preserves official held-out splits, reserves a deterministic
5% validation partition grouped by source passage/function (initial user prompt
for message datasets), removes exact duplicate prompts, and excludes training
groups that overlap official holdouts. This is not semantic decontamination or
a comprehensive privacy review. Cross-dataset review is required before mixing.
Maintain separate profiles/artifacts for each track and base model revision.

## Weight-training gate

Railway's platform use-cases documentation says GPU compute is not supported
adequately: https://docs.railway.com/platform/use-cases. Current model containers
are CPU inference workers, not GPU trainers. Their quantized GGUF inference files
must not be treated as ordinary trainable Transformer checkpoints.

For production fine-tuning, select the exact trainable base checkpoint matching
each inference family and review its license/chat template. Use an isolated GPU
worker with PEFT/LoRA; save adapters, optimizer state, configuration, base revision,
dataset hashes and learning curves. Begin with one suitable model, compare with
its unchanged baseline, then convert/package only after independent evaluation.
An external GPU deployment requires separately selecting/authorizing its provider.
No such provider is provisioned here. No model weights have been trained here.

## Evaluation and promotion

Freeze and hash holdouts before training. Never copy previous failed benchmark
answers into training and then report those same questions as independent proof.
Use new subject-stratified questions alongside the existing regression suite.

- Conversation: constraint adherence, multi-turn consistency, unsupported claims.
- Coding: isolated execution tests, correctness and regressions; not text similarity.
- Grounding: answerability, exact answer/F1, citation support and retrieval relevance.
- Law: jurisdiction/date identification, accurate holding, valid source support,
  abstention when material is insufficient, plus qualified human review.
- All tracks: baseline and candidate p50/p95 first-token and total latency, timeout
  rate, memory and throughput on the same deployment configuration.

Promotion must require no critical legal/citation failures, no regression on
general/grounding holdouts, and an explicit latency target. Small benchmark passes
alone do not establish public legal-advice readiness. No automatic promotion exists.

## Additional researched candidates (not ingested)

- LawInstruct: multilingual legal instruction data; 9.8 GiB compressed / 116.5 GiB
  expanded per card. Review each underlying source and jurisdiction. Its MIT card
  label does not settle all component rights.
- Multi-LexSum: useful civil-rights case summaries, but summaries/metadata are
  CC BY-NC; commercial permission must be resolved before inclusion.
- Tulu-3 SFT: broad instruction mixture; review component licenses/contamination.
- LegalBench and AdaptLLM law-tasks: evaluation only in our workflow; never training.

These are candidates, not assertions that every source is suitable or current.
