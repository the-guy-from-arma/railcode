# Railway-only continuation policy

Dataset preparation is not training. Adapter training is not deployment.
Every completed preparation reports integrity/counts/split overlap/timing; every
completed training run must report candidate-versus-base behavioral metrics.
Failures and rejected candidates remain recorded. Never describe a queued run as completed.

Use only Railway for downloads, preparation, weights, adapters and detailed samples.
The operator's PC may hold code, license metadata and aggregate results only.
Do not add containers just to increase stored data: current two 50 GB volumes have
headroom. Use at most one CPU training job on the 16 vCPU / 24 GB service at a time.
Bound each training run to 40 minutes and evaluation to 20 minutes. Never auto-promote.

Review each candidate collection's actual files, immutable revision, hashes,
source/component rights and subject relevance. Keep jurisdiction, date and license
provenance. No arbitrary dataset scripts, pickles or remote model code execution.
Science/reasoning data with unclear or noncommercial rights stays out of product
training. Recheck licensing rather than assuming the uploader's tag covers sources.

Use validation for iterative model/hyperparameter selection. Do not repeatedly
tune on the official test split until it passes. Preserve untouched test examples
for final confirmation; explicitly exclude examples already inspected. Report
short-passage selection bias and base-model pretraining contamination uncertainty.

Initial grounding screening targets, fixed before future runs: at least 128
balanced development questions, answerable token F1 >= 0.80, canonical abstention
accuracy >= 0.90, and no subgroup regression against the same base. These are
engineering screens, not a certification of general or legal readiness. Confirm
on a separately frozen unseen test cohort before considering a deployment trial.
Also test multi-turn behavior, strict supplied-only instructions, actual citation
support, coding execution and jurisdiction/date distinctions as separate tracks.
Legal release requires qualified review; passage extraction does not establish it.

Current scope: improving a Qwen3-1.7B CPU feasibility candidate. Existing fleet
models need their own base-specific training/evaluation; adapters cannot transfer
across model families. Prepared BoolQ and SmolTalk summaries are not yet consumed
by the SQuAD-only experiment. Do not imply all collected data trained all models.

Stop a run on nonfinite loss, memory failure, corrupt data or timeout. Investigate
the cause before retrying. Keep iteration bounded and evidence-driven; downloading
more collections is not a substitute for correcting a failed objective or evaluator.
Do not repeat an identical experiment hoping for improvement. Record the changed
data selection, objective or hyperparameters and the failure it addresses. Fresh
adapters are separate candidates, not cumulative training of the live fleet.

Separate response format from answer correctness. Round 4 BoolQ improved strict
yes/no format scores but not label accuracy when explanations were allowed.
For BoolQ, require label-accuracy non-regression in addition to format metrics;
report ambiguous/unclassified outputs. Do not call formatting gains reasoning gains.
