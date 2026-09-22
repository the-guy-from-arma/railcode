# Shared knowledge and model discovery

Owner dashboard: Model discovery and Knowledge library. Ordinary developer roles cannot administer either.

Model discovery searches the public Hugging Face GGUF catalog, inspects individual file sizes and records up to 20 watched repository revisions in /data/research/models.json. Every six hours the running gateway checks watched repositories. Alerts indicate repository revisions, not proven model improvements. The weight-file budget is only a pre-screen; CPU speed, total RAM including KV cache, split-file totals, runtime compatibility and licensing require validation. No automatic installation or replacement occurs.

Deploy knowledge/Dockerfile from repository root in an isolated Railway project/environment. Attach an 8 GB persistent volume at /data. Set a random KNOWLEDGE_KEY (32+ characters), KNOWLEDGE_DIR=/data/knowledge and KNOWLEDGE_BUDGET_BYTES=6442450944. The default budget leaves room on the requested volume. Set the main gateway KNOWLEDGE_URL to the service HTTPS domain and KNOWLEDGE_KEY to the matching private credential. Neither appears in renderer responses. Service is single-replica; do not mount multiple writers against its manifest.

Imports require official archive HTTPS URLs, snapshot date, article URL base, license and expected SHA-256. DNS is checked and pinned; redirects must stay on allowed source hosts. Kiwix mirrors outside this allowlist are intentionally rejected until reviewed. Download and indexing are serialized. XML imports use an isolated Python process, reject entities/DTDs, skip non-article namespaces, split text into overlapping 1,400-character passages at 1,000-character intervals, and create SQLite FTS5 indexes. Archives with more than 500,000 articles are rejected. Large pages above 250,000 characters are skipped. ZIM uses its native full-text index. Import failure leaves existing collections available. Interrupted staging files are discarded at restart; owner can reimport. Indexes and archives live independently of model weights.

Retrieval preserves collection identity, fictional-universe category, article title, source URL, license and snapshot date. Current retrieval is lexical, not semantic; XML template rendering is basic. Add a proper wikitext renderer and corpus relevance benchmarks before claiming comprehensive coverage. ZIM article excerpts need relevance verification on real archives. Chat context is bounded to four short excerpts. Retrieval outages currently let chat continue without references. No claims of live search should be made.

Verified Kiwix catalog on 2026-09-22:
- Simple English full text, no pictures, May 2026: 982,788,870 bytes; SHA256 503b74027d101ec13b272f1ebbd23473e1d260be71a35a71141dfc985fd20d0a.
- English movies no pictures, July 2026: 2,547,879,212 bytes; SHA256 5d902598fd69afac9f84967843a8dbad3a7600d6601c275fca7b744bca654287.
- Full English mini September 2026 is listed at 13 GB and does not fit the requested 8 GB volume.
Catalog: https://download.kiwix.org/zim/wikipedia/

Relevant source repositories: https://github.com/openzim/mwoffliner (Wikipedia ZIM generation), https://github.com/saveweb/wikiteam3 (MediaWiki exports), https://github.com/DataManagementLab/fandomCorpus (research corpora for Star Wars and Harry Potter; not assumed current). Official Fandom export discovery is per wiki at Special:Statistics. No Fandom dataset is considered installed until its archive, license, date and search results have been verified. GitHub repository activity is not the dataset snapshot date.

Studio reference: a concise, attributed summary of the user-supplied Thunder Buddies Studios biography, with planned projects distinguished from launched products. It does not publish the biography's personal-safety details or allegations.

## Multi-container deployment and local cleanup

The gateway accepts KNOWLEDGE_NODES, a server-only JSON array of up to ten {id,url,key} entries. Requests query all configured nodes concurrently, deduplicate excerpts and merge their ranks. One unavailable node does not hide healthy results; the owner UI marks partial availability. Imports and removals require a specific node ID when more than one is configured. Never send this environment variable to the renderer.

Four services/volumes have been provisioned in Railway project ce228dcc-ec43-4d99-8eb9-25bbe42fad29: Wikipedia A/B, Simple English and movies. They are not yet verified live collections. Actual volume capacity on this account is 5,000 MB per service, and the current UI exposes no resizing control. The user approved two 8 GB volumes, but that capacity has not been provisioned. Respect actual disk free space; do not confuse the 8 GB RAM plan limit with disk.

English mini September 2026 is exactly 14,386,799,064 bytes (13.40 GiB), SHA-256 350d8956ee3d7abe2839c464c3a983f93d6934a16c7f04b10715b49439dfd349. Mini is a compact introduction collection, not every full Wikipedia article. knowledge/shard_zim.py rebuilds text into independent full-text-indexed ZIMs, preserves source metadata and records excluded redirects/assets and checksums. It fails rather than declaring an oversized shard ready. Rebuild on staging storage, not on a nearly full production volume. The real 20-article ZIM test verifies independent indexes and size/overwrite/checksum rejection. Large-corpus validation is still pending.

Prepared archives use authenticated /uploads allocation, bounded ordered chunks, and checksum/index verification before registration. Interrupted uploads are discarded on service restart; local files remain available for retry. knowledge/upload-prepared.mjs records a receipt after remote size/checksum/status verification. Production content searches must also pass before cleanup.

USER REQUIREMENT: After verified Railway upload and representative search checks for every required collection, delete this task’s local downloaded wiki archives and generated collections. Temporary files are under work/knowledge-archives in the parent task workspace. Verify each resolved path is within that exact directory before deletion. Do not remove unrelated user files, credentials, source code, source catalogs or verification receipts. A Git push by itself is not sufficient proof of a successful data upload. Never commit large archives or secrets to Git. Prefer direct-to-volume downloads for smaller archives, avoiding local copies entirely.

The owner catalog includes 391 entries discovered from Kiwix and original legal/news publishers on 2026-09-22; catalogued does not mean installed. National Archives bulk/computational case-law use requires permission. Columbia JLM hosted retrieval rights remain under review. CourtListener joins, CLML legislation, current-news update feeds and language-aware retrieval are not yet implemented. Never claim complete all-court/all-language coverage.
