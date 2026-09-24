# ThunderLink shared research

The existing chat gateway remains responsible for model choice and identity. All conversational routes can receive the same live evidence through `knowledgeClient`; current-information questions and explicit Research mode use the live service. Normal conversation history and attachments are not forwarded to search. Queries containing recognizable credentials, email addresses, or local paths are excluded. This heuristic does not constitute complete personal-data detection.

## Railway services

- `research-search`: 2 vCPU / 2 GB RAM, pinned SearXNG image, private network only.
- `research-reader`: 4 vCPU / 4 GB RAM, authenticated HTTPS, four concurrent requests; Trafilatura extracts full pages rather than treating search snippets as evidence. Public HTTPS only, DNS resolution pinned to public IPs, redirects revalidated, bounded body sizes. Source date and retrieval time are distinct.
- `research-preparation`: 4 vCPU / 8 GB RAM, mounted Railway volume. Downloads pinned Aya train/test splits and the multilingual ONNX retrieval model directly from Hugging Face. Checks size and publisher SHA-256 where available, records split counts, serves authenticated passage ranking. Preparation is **not fine-tuning**.

The isolated `deploy/global-research` branch omits the root web application's `railway.json`; service-specific Dockerfile settings control builds. Per-service watch paths prevent reader edits from interrupting preparation. No weights, datasets, browser packages, or third-party repositories are downloaded to the user's computer.

## Deliberate boundaries

- Existing MCP SDK/client retained; no redundant replacement framework.
- Haystack and LangGraph were alternatives, not simultaneous requirements. Current bounded runtime is retained.
- Crawl4AI not adopted; Trafilatura supplies the selected extraction path.
- Playwright browsing and Docling conversion require a separate, resource-limited untrusted-document/browser worker with controlled outbound networking; they are not claimed implemented by the HTML reader.
- pgvector indexing requires a measured migration of the existing knowledge indexes and PostgreSQL extension availability. The initial live service ranks request-time passages and does not claim persistent semantic indexing.
- Five additional collection workers prepare pinned Wikipedia (two evenly balanced shards), Infinity-Instruct, xLAM, and the user-approved FineWeb2 subset. All use dedicated 50 GB volumes. Wikipedia workers use 2 vCPU/4 GB RAM each, Infinity 2 vCPU/4 GB, xLAM 2 vCPU/2 GB, and FineWeb2 4 vCPU/8 GB. Stored collections are not automatically treated as verified facts or searchable indexes. Existing Wikipedia retrieval remains in its existing services.
- FineWeb2 selection covers the first train and test shards for Spanish, French, German, Arabic, Chinese, Hindi, and Portuguese: 34.44 GB, not the complete repository. Infinity and xLAM require Hugging Face gated-access authorization before acquisition can succeed.
- No training run or public model promotion occurs during source preparation. Aya test data is retained separately for evaluation.
- Search availability varies by upstream engine; empty or failed retrieval cannot establish that a factual answer is verified. Passage ranking does not prove claim entailment. Human-reviewed multilingual and citation benchmarks remain necessary.

## Configuration

Web gateway: `RESEARCH_URL` and server-only `RESEARCH_KEY`.
Reader: fixed `SEARCH_URL`, optional `RANK_URL` and `RANK_KEY`, `ACCESS_KEY`.
Preparation: `ACCESS_KEY`; artifacts remain below `/data/research`.

Public branding remains ThunderLink. Upstream provenance is retained in the separate notices and private integrity records.
