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
resources/operator/source in every packaged desktop application. The adapter
communicates with this independent program through its JSON command-line interface.
Python and third-party dependencies retain their own bundled licenses.
