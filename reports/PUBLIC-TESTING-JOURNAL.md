# Public testing journal — 23 September 2026

The PWA account menu now links to `/testing` in place of Help. The page is available without an account. It is a dated engineering snapshot, not a live model-health view.

## Published coverage

- 36 documented rounds, spanning the earliest retained September 21 platform assessment through the September 23 conversation-mode and publication checks.
- 2,089 retained individual records, including repeated cumulative software-regression runs. This is **not** a count of distinct model prompts.
- 32 model scorecards, preserving 10 numeric passes, 20 failures and 2 unavailable entries.
- 302 main release-screen attempts, 12 additional legal probes and the earlier 155-attempt reference screen.
- Five paired CPU pilot experiments. The fifth trial was retrieved through a read-only status check; no new experiment was started or promoted.
- Earlier desktop milestones, distributed-inference diagnostics, V2 qualification, legal screens, reference import checks, preparation integrity checks and operational workflow assessments.

Basic presents summaries and outcomes. Advanced adds searchable, paginated questions, historical responses and regression records. Both views expose methods and limitations. Model comparisons share the same release-screen rubric. Cross-round comparisons show scope side by side without inventing improvement deltas between different cohorts. The training charts compare base/candidate within each trial.

Individual reports download as complete readable text. The reviewed public dataset downloads as JSON. Print summary / PDF prints the visible report summary and current evidence page; use the complete text download for all records. The screenshot is an actual tested control, and the logo reuses the existing transparent desktop SVG.

## Publication boundary

`scripts/build-testing-history.mjs` reads retained private evidence and projects only approved fields into `ui/testing/history.json`. It requires the private evidence workspace to regenerate; the deployed server only needs the generated public assets. The script does not fetch models, datasets, or run inference.

No raw report, runtime log, configuration, account record or private manifest is served. Addresses, account strings, operational identifiers, internal routes and credential-shaped text are removed. Original references and source URLs in model answers are omitted as part of this conservative export. Historical inaccurate model statements remain visibly labeled as test output.

`scripts/testing-public.mjs` enforces the output field allowlist and leak checks. Frontend rendering uses text nodes, not HTML injection. The server exposes only explicitly listed static assets, with a restrictive content security policy. A private source manifest remains outside the public UI directory.

Some early checks survive only as written assessments. Duplicate report copies, configuration inventories, source catalogs and runtime/identity logs are not additional benchmark runs. The page makes no claim to reconstruct unrecorded tests. Remote early cold-load logs and detailed training example outputs that were not retained locally are represented by their recorded aggregate assessments, not fabricated transcripts.

## Verification

142 regression tests passed. The first run had 141 passes and one XML-import failure because the default Python environment lacked `defusedxml`. Setting `KNOWLEDGE_PYTHON` to the existing prepared interpreter fixed the test environment; no assertions or production behavior were weakened.

The three new tests cover privacy projection, preserved score/attempt counts, training gate failures, anonymous public access, and denial of private report paths. The browser check covers desktop and 390px phone widths, Basic/Advanced keyboard navigation, score/search/category filters, comparisons, all five training trials, dialog dismissal, pagination and complete text downloads. An adversarial report fixture confirmed untrusted strings do not become executable HTML. No page exceptions were observed.

Publication does not change inference availability, start benchmark schedules, download archive/weight data, or restart stopped model services. Only the gateway's public UI deployment is updated.
