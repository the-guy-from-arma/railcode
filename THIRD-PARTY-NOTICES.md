## Hosted model attribution

Built with Llama and other open-source projects.
Llama 3.2 license: https://www.llama.com/llama3_2/license/
Model weights retain their upstream licenses and notices. See ADVANCED-MODELS.md.

## File parsing dependencies

Document extraction uses pypdf (https://github.com/py-pdf/pypdf) and image validation uses Pillow (https://github.com/python-pillow/Pillow). Their upstream license notices are retained in the installed Python distributions. These libraries do not execute uploaded source files or document macros.

## Desktop operator component

The unmodified Python CLI and core in operator-source are from:
https://github.com/Marways7/cua_desktop_operator_cli_skill
Pinned commit: c91c99b69116fad746d8fbe4917918dee8837cf0
Copyright (C) 2026 Marways7 and contributors.
License: GNU Affero General Public License v3.0 (operator-source/LICENSE).

The complete corresponding source and instructions ship beside the component in
resources/operator/source in the legacy RailCode packages. ThunderLink Code's
new desktop/code package does not bundle or enable this operator. The legacy adapter
communicates with this independent program through its JSON command-line interface.
Python and third-party dependencies retain their own bundled licenses.

## ThunderLink Code desktop foundation

These packages are used as dependencies, not copied reference-app implementations:

* Electron 44.4.3 — https://github.com/electron/electron — MIT; Electron and Chromium notices accompany the packaged runtime.
* Monaco Editor 0.52.2 — https://github.com/microsoft/monaco-editor — MIT, Microsoft Corporation. Bundled LICENSE and ThirdPartyNotices.txt are retained.
* xterm.js 6.0.0 and addon-fit 0.11.0 — https://github.com/xtermjs/xterm.js — MIT, xterm.js authors. Package licenses are retained.
* node-pty 1.1.0 — https://github.com/microsoft/node-pty — MIT, Microsoft Corporation and contributors; includes upstream ConPTY/WinPTY notices in its dependency directories.
* node-addon-api (transitive node-pty build dependency) — MIT, Node.js contributors; installed license retained.
* electron-builder 26.0.12 — https://github.com/electron-userland/electron-builder — MIT; development packaging tool, not an agent runtime.

The shared ThunderLink stream decoder and branding assets are reused from this
repository. No source from the coding-agent reference projects listed in
THUNDERLINK-CODE-ARCHITECTURE.md is copied or bundled. AGPL reference applications
and components are excluded from the new foundation package.


## Shared knowledge service

See knowledge/THIRD-PARTY-NOTICES.md for python-libzim, defusedxml and source-content attribution requirements.


## Storm V2 hosted model attribution

The hosted Railway workers use quantized third-party model weights; ThunderLink branding does not imply original training of these upstream models. Weights are not bundled in the Windows executable. Exact repositories, pinned revisions, filenames, SHA256 hashes and vision projectors are recorded in model-releases/storm-v2-candidates.json.

Upstream authors: Qwen (Qwen3.8-27B, Qwen3.5-9B, Qwen3-Coder-30B-A3B-Instruct), Mistral AI (Devstral-Small-2-24B-Instruct-2512 and Ministral-3-14B-Instruct-2512), and Google (Gemma 4 E2B and 12B). GGUF conversions are provided by bartowski, mradermacher, Mistral AI and Google as identified in that manifest. Consult each pinned publisher model card and accompanying license for the applicable model terms; preserve those terms and attribution in any redistribution. This notice does not replace upstream licenses.


## Qwen3.8-27B isolated Railway candidate

Original weights by the Qwen Team / Alibaba Cloud: https://huggingface.co/Qwen/Qwen3.8-27B (Apache License 2.0). Quantized GGUF and vision projector by Unsloth AI: https://huggingface.co/unsloth/Qwen3.8-27B-GGUF (Apache License 2.0). License text: https://www.apache.org/licenses/LICENSE-2.0 . The pinned artifact identifiers are in model-releases/frontier-2026-09-23.json. These weights are downloaded only into the isolated Railway model volume; they are not embedded in the PWA or desktop executable. No other model in that candidate inventory has been installed.
