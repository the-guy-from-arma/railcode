# Training preparation notices

No third-party repository source code was copied into the pipeline.

Runtime: Apache Arrow / PyArrow 23.0.1, Apache License 2.0,
https://github.com/apache/arrow/blob/main/LICENSE.txt; Python and the Debian-based
official Python image retain their respective bundled license notices.

Prepared datasets retain provenance in every record and the immutable catalog:

- HuggingFaceTB SmolTalk **smol-constraints, smol-rewrite and smol-summarize only**, Apache-2.0.
  https://huggingface.co/datasets/HuggingFaceTB/smoltalk
- BigCode self-oss-instruct-sc2-exec-filter-50k, Open Data Commons Attribution.
  https://huggingface.co/datasets/bigcode/self-oss-instruct-sc2-exec-filter-50k
- SQuAD v2, Rajpurkar et al., CC BY-SA 4.0. Derived prepared records retain this
  license; preserve attribution and share-alike requirements when redistributing.
  https://huggingface.co/datasets/rajpurkar/squad_v2
- BillSum, FiscalNote / Kornilova and Eidelman, CC0-1.0.
  https://huggingface.co/datasets/FiscalNote/billsum
- BoolQ, Google Research / Clark et al., CC BY-SA 3.0. Derived prepared records
  retain attribution and share-alike obligations. Official validation is held out.
  https://huggingface.co/datasets/google/boolq

Datasets are stored in Railway volumes, not embedded in the application executable
or committed to Git. Refer to each pinned source card in catalog.json for provenance.

CPU pilot runtime: PyTorch 2.10.0 (BSD-style license), Transformers 4.57.6
(Apache-2.0), PEFT 0.18.1 (Apache-2.0); package distributions retain licenses.
Pilot base: Qwen/Qwen3-1.7B, Apache-2.0, revision recorded in cpu-pilot.json.
https://huggingface.co/Qwen/Qwen3-1.7B
