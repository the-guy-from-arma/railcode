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

The continuation adds BoolQ (CC BY-SA 3.0) for passage-based yes/no reasoning and
SmolTalk smol-summarize (Apache-2.0) for supplied-text summaries. Seven prepared
collections now contain 369,026 train / 19,366 validation / 29,282 held-out records.
New preparations include a streaming integrity benchmark before READY publication.
These counts include prepared data, not a claim that all records trained a model.

`experiment_runner.py` supports bounded operator-launched grounding and BoolQ
experiments on Railway only. It refuses active concurrent jobs and existing run
directories, holds a process lock, checks disk headroom, and evaluates each trained
candidate on validation questions. Run configurations and results persist. It has
no public launch endpoint and never promotes an adapter. See EXPERIMENT-POLICY.md.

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

## Railway CPU weight-training trial

The user requires Railway-only infrastructure. A separate `cpu-lora-pilot` service
runs actual CPU LoRA training, not just data preparation. It has 16 vCPU, 24 GB RAM
(the account rejected 32 GB), a separate persistent volume and a 45-minute process
deadline. It never runs locally or replaces a fleet model automatically.

The feasibility trials use the Apache-2.0 Qwen3-1.7B trainable checkpoint,
pinned in cpu-pilot.json, with 64 then 128 passage-grounding examples and 16 distinct
validation examples. It trains rank-8 query/value adapters, masks prompt tokens,
rejects truncated samples, uses float32 CPU, and compares token-weighted validation
loss before/after. The second trial excludes the eight official-test examples
inspected during the first trial from its fresh evaluation. A small loss improvement
is not evidence of legal competence. Record timing before considering larger runs.

CPU fine-tuning is supported by Transformers; this avoids a GPU provider but can
be much slower for large models. Existing quantized GGUF inference files are not
used as trainable Transformer checkpoints. Each candidate adapter is tied to its
base revision; an adapter cannot be freely moved between fleet model families.

The service starts a single pilot on a fresh volume and persists state, logs,
metrics and the adapter. Restarts mark an in-flight job interrupted instead of
silently rerunning training. Failed/interrupted pilots require an operator-reviewed
retry. No external GPU provider is provisioned.

References: https://huggingface.co/docs/transformers/perf_train_cpu and
https://huggingface.co/docs/peft/en/package_reference/lora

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

## Measured Railway results — 2026-09-23

All five datasets are prepared: 270,289 training, 14,117 validation and 20,940
official test records. Preparation and CPU training each have a separate 50 GB
volume. No dataset or model weights were downloaded to the operator's PC.

Trial 1 trained 64 steps in 116.85 seconds but abstained on every evaluation
question. It was rejected despite lower validation loss. Trial 2 trained 128
steps in 218.73 seconds, using 75% answerable examples and a lower learning rate.
On 16 fresh short-passage questions, exact match improved from 12.5% to 37.5%
and token F1 from 0.303 to 0.464. Answerable exact match was 5/8, but unanswerable
exact match was only 1/8. Both candidates remain blocked from public deployment.
These samples establish CPU feasibility, not legal or general-model readiness.

Adapters and detailed evaluation outputs remain on Railway. Authenticated CPU
`/status` exposes both experiment summaries. Restarts do not rerun training.
Next experiments require larger frozen holdouts, answerability improvements,
subject-specific evaluations and explicit latency targets before promotion.
