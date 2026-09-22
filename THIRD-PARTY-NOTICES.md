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

## ThunderLink Code JSON language server

vscode-json-languageserver 1.3.4 — Microsoft Corporation — MIT. Upstream: https://github.com/microsoft/vscode/tree/main/extensions/json-language-features/server. Its npm package omits the standalone license file; the upstream MIT license is included in `desktop/code/JSON-LANGUAGE-SERVER-LICENSE.txt` and shipped in the application. ThunderLink supplies its own restricted stdio adapter, with no filesystem/HTTP schema providers.

Its dependencies include vscode-json-languageservice, vscode-languageserver, vscode-languageserver-protocol/types/textdocument, vscode-jsonrpc, vscode-uri, jsonc-parser, request-light, and their transitive dependencies. Their package license notices remain in node_modules. No new reference-application source was copied for Phases 3–4.

### Proxy dependency license text

agent-base 4.3.0, http-proxy-agent 2.1.0 and https-proxy-agent 2.2.4 include the following license in their upstream README files. It is reproduced here so packaging that excludes dependency READMEs still retains it.



### es6-promisify 5.0.0

The npm package omits a standalone license. Upstream license from https://github.com/digitaldesignlabs/es6-promisify/blob/master/LICENSE:

Copyright (c) 2014 Mike Hall

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
